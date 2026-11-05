# Next phases (merged into TASKS.md and PROGRESS.md on 2026-11-05)

Requested 2026-11-05 by SGA. Not yet merged into `TASKS.md` / `PROGRESS.md`: on approval these sections are appended to `TASKS.md` unchanged, rows are added to `PROGRESS.md`, and old task 10.6 moves to the very end (it only files the launch close-out; everything it needs is already built).

Decisions made with SGA (2026-11-05):
- **Finance requests** are a new record type (`FIN-` IDs) with their own Finance tab, not initiatives.
- **Finance access:** Finance committee members plus Leadership only. Everyone else cannot see the tab or the records.
- **Finance fields:** request description, SGA point of contact (member), RSO point of contact (free text name and email), actions taken (dated log), amount requested and approved, status workflow (editable list in Settings), PO or invoice number, attached documents, due or payment date with reminders.
- **Minutes AI** produces suggestions only, reviewed one by one. A person ticks, edits and confirms; nothing saves automatically.
- **Minutes data:** PDF, Word or pasted text. Same Anthropic key, off switch and cap as autofill (D11), plus its own usage logging. Minutes are stored as a document tied to a committee and meeting date; accepted items link back to them.
- **Order:** finance, then minutes, then the UI restyle, then the filing of 10.6.
- **UI restyle** (JHU brand colors, light mode default, less generic look) is designed in the Claude canvas with SGA first (task 13.1), then built.

Open assumptions to confirm before building: (a) "Finance committee" access means anyone holding a position in the Finance committee, any tier, plus Leadership; (b) the minutes extraction model is Sonnet 5.5 by default (`MINUTES_MODEL` env, falling back to `claude-sonnet-5-5`) because long minutes need judgment, while autofill stays on Haiku.

Model choices: Opus for security-sensitive schema and for taste-heavy design work; Sonnet high for multi-file features with real logic; Sonnet medium for conventional forms, pages and tests; Haiku for fully specified mechanical work. Reviews use `phase-reviewer` (Opus, medium).

---

# Phase 11: Finance tracker

## 11.1 Finance schema, access and audit trail
- agent: build-opus-high
- depends: 10.4
- gate: none

**Build**
- Migration: `finance_requests` (id, ref `FIN-nnnn` with the existing ref-sequence pattern, title, description, requested amount, approved amount, status, PO or invoice number, due or payment date, SGA point of contact member, RSO name, RSO email, created and updated by, archived), `finance_actions` (dated log: request, member, note, optional status change), links to the existing `documents` system, and a configurable `finance_statuses` list that reuses the Settings list pattern (kind mapping, can't delete one in use).
- Access: a new capability `finance_access` granted to members with a position in the Finance committee (any tier) and to Leadership. RLS on every new table, security-invoker reads, writes through Server Actions only, the same pattern as the other tables. Update the access matrix in `ARCHITECTURE.md`, `src/lib/permissions.ts` and its tests.
- Changelog entries for every change, the abandon-style guard for closing a request without an outcome note.
- pgTAP: each tier sees and writes what the matrix says; notebook privacy guard untouched.

**Done when**
- pgTAP covers every tier for every table; a non-Finance Senator and a Viewer read nothing and write nothing.
- `pnpm verify` passes.

## 11.2 Finance server actions and queries
- agent: build-sonnet-medium
- depends: 11.1
- gate: none

**Build**
- Zod schemas in `src/lib/schemas`, Server Actions (create, edit fields, add action, change status, attach and detach documents, archive), queries for list (filters: status, SGA contact, RSO, overdue, amount range; search; paging) and detail, using the existing document attach, record-link and changelog helpers.
- Money handling: integer cents in the database, formatted as dollars in the UI helpers.

**Done when**
- Unit tests for schemas and amount handling; Server Actions refuse callers without `finance_access`.

## 11.3 Finance tab: list and request page
- agent: build-sonnet-medium
- depends: 11.2
- gate: none

**Build**
- New Finance tab (visible only with `finance_access`, listed in `src/lib/nav.ts`, `G` then `F`), a table with the shared filter bar and saved column choices, a New request sheet and form (`RecordForm`), and the request page: fields editable in place, actions log with an "Add action" form, status change, documents panel, record links. `StatusBadge` for status, American dates and dollar formatting, phone layout, empty states.

**Done when**
- A Finance chair creates a request, logs an action, changes its status and attaches an invoice in under a minute (Playwright); the page fits 375px.

## 11.4 Finance in the rest of the platform
- agent: build-sonnet-medium
- depends: 11.3
- gate: none

**Build**
- Reminders: requests past their due date or stalled in a status for the Settings number of days appear in My Work, the reminder job and notifications (reuse `private.notify` with dedupe keys).
- Global search (finance results only for users with access), CSV export of the Finance list, inclusion in the end-of-term ZIP and its importer, a Finance block on the dashboard for those with access, Settings section for finance statuses and stall days, `docs/exports.md` updated, `src/server/notebook-privacy.test.ts` allow-list reviewed.

**Done when**
- A non-Finance user's search, export, dashboard and reminders show no finance data (tested); the term export re-import test passes with finance rows included.

## 11.5 Finance demo data
- agent: build-haiku-medium
- depends: 11.4
- gate: none

**Build**
- Add 8 to 12 finance requests with actions, mixed statuses, some overdue, to `supabase/seed/demo.sql` using relative dates; make `pnpm test:seed` assert a non-zero finance count and idempotence.

**Done when**
- `pnpm test:seed` passes; the main demo database is not reset (load through the existing demo-load path only in a scratch database).

## 11.6 Finance tests: permissions, accessibility, keyboard
- agent: build-sonnet-medium
- depends: 11.5
- gate: none

**Build**
- Add Finance rows to the matrix in `e2e/helpers/matrix.ts` and the generated permissions spec, add the new pages to the axe sweep and the keyboard spec, and time "log a finance action" with the usability timing spec.

**Done when**
- Every matrix cell for Finance has a test; axe finds no serious or critical issues on the new pages; the new task finishes in under 30 seconds.

## 11.R Phase 11 review
- agent: phase-reviewer
- depends: 11.6
- gate: none

Review finance for permission leaks (RLS, exports, search, reports, dashboard, notifications), money handling, spec gaps and design drift. Findings follow the usual must-fix, should-fix and nice-to-have handling; tag `phase-11-done`.

---

# Phase 12: Meeting minutes to action items

## 12.1 Minutes storage and extraction service
- agent: build-sonnet-high
- depends: 11.R
- gate: none

**Build**
- Migration: `meeting_minutes` (committee, meeting date, title, document link, uploaded by, status) reusing the documents bucket and attach rules, `minutes_suggestions` (minutes, kind `task` or `initiative`, title, description, proposed owner member or free text, proposed due date, committee, source excerpt, status pending, accepted, rejected, created record link), RLS (uploaders and the committee's members, Leadership; same pattern as documents), pgTAP.
- Extraction service in `src/server/minutes/`: text from pasted text, PDF (document block) and Word (text extraction), model from `MINUTES_MODEL` defaulting to `claude-sonnet-5-5`, structured JSON schema output, injection-safe prompt (the minutes are data, never instructions), Zod validation of the response, shared on/off switch and monthly cap with autofill, usage logged to the existing usage table with a `feature` column, errors leave nothing half-saved.
- Read the `claude-api` skill before writing the request code.

**Done when**
- With the API mocked: a sample minutes document yields the expected tasks and initiatives; a failing or malformed response saves nothing and reports a clear message; the cap and off switch are enforced; a minutes file containing instructions to the model does not change the output shape (tested).
- Live accuracy is left to SGA after launch (noted in the report).

## 12.2 Review and accept screen
- agent: build-sonnet-high
- depends: 12.1
- gate: none

**Build**
- "Upload minutes" from a committee page and from +New: choose committee, meeting date, file or pasted text; show progress; then a review list of suggestions with accept, edit and reject per item and "accept selected". Accepting creates a task (owner, due date, link to the committee) or an initiative (through the normal create flow and its validations), links it to the minutes, and writes the changelog. Warn about likely duplicates of existing open initiatives or tasks (trigram similarity). Nothing is created until the person confirms.

**Done when**
- Playwright: upload sample minutes with the extraction mocked at the service boundary, accept two items and reject one, and see the records linked from the minutes and from the committee; a user without log permission cannot upload; phone layout fits.

## 12.3 Minutes in settings, search, exports and reminders
- agent: build-sonnet-medium
- depends: 12.2
- gate: none

**Build**
- Settings: separate usage line for minutes, optional switch to disable minutes while autofill stays on. Minutes in global search, CSV export and the term ZIP (with files) and its importer, pending suggestions counted in My Work for the uploader, privacy note on the upload screen (minutes are sent to the Anthropic API when processed), `docs/ADMIN-HANDBOOK.md` and `docs/LAUNCH.md` environment notes.

**Done when**
- Tests per section; the term export re-import test passes with minutes; the notebook privacy test still passes.

## 12.4 Minutes tests
- agent: build-sonnet-medium
- depends: 12.3
- gate: none

**Build**
- Add minutes rows to the permissions matrix spec, axe sweep, keyboard spec and usability timing ("upload minutes and accept an item" under 30 seconds with the service mocked).

**Done when**
- Every cell has a test and the sweeps are clean.

## 12.R Phase 12 review
- agent: phase-reviewer
- depends: 12.4
- gate: none

Review minutes for permission leaks, prompt-injection handling, data retention, cost controls, spec gaps and design drift; tag `phase-12-done`.

---

# Phase 13: Interface restyle

## 13.1 Design rounds in the Claude canvas
- agent: human (orchestrator session works with SGA in the design canvas: https://claude.ai/artifact/W9utdAietZy19EwbZLY4Ss)
- depends: 12.R
- gate: approval

Iterate three directions to one, extend to the dashboard, an initiative page, the communications log with the quick-log sheet, Finance, the minutes review screen, a settings page and the phone layouts. Output: `plan/DESIGN-DIRECTION.md` with colors, type, spacing, components and the approved canvas link. Light mode is the default. Fonts: JHU's approved open-source families self-hosted (confirm Hopkins Slab licensing and the JHU web-font guide first).

**Done when**
- SGA approves the written direction.

## 13.2 Tokens, theme default and fonts
- agent: build-sonnet-high
- depends: 13.1
- gate: none

**Build**
- Rewrite `src/styles/tokens.css` and the contrast rules in `tokens.test.ts` for the approved palette; light is the default (dark stays available by the existing switch but never follows a dark system setting unless chosen); self-host the fonts with `next/font`; update `DESIGN.md` and the `/dev/components` gallery.

**Done when**
- `pnpm check:contrast` passes for every pair; first paint is light for a dark-mode system setting.

## 13.3 App shell and shared components
- agent: build-opus-high
- depends: 13.2
- gate: none

**Build**
- Restyle navigation, top bar, sheets, tables, filter bar, forms, buttons, badges, empty states, toasts and the breadcrumb to the approved direction, removing generic defaults (rounded-card shadows, gradient washes, uniform spacing). Keep component APIs stable.

**Done when**
- The gallery and prototypes match the approved canvas at 1440px and 375px; unit tests pass.

## 13.4 Restyle pages, batch 1: Home, Initiatives, Communications
- agent: build-sonnet-high
- depends: 13.3
- gate: none

## 13.5 Restyle pages, batch 2: Committees, Contacts, Calendar, My Work, Finance
- agent: build-sonnet-high
- depends: 13.4
- gate: none

## 13.6 Restyle pages, batch 3: Reports, Settings, Sign-in, Welcome, Profile, Minutes, emails and PDFs
- agent: build-sonnet-high
- depends: 13.5
- gate: none

Batches 13.4 to 13.6: apply the approved direction page by page using only tokens and shared components; fix phone layouts and empty states; no behavior changes.

**Done when (each)**
- Axe finds no serious or critical issues on the batch's pages, both themes; existing e2e specs pass with selector-only edits; screenshots at 1440px and 375px match the canvas.

## 13.7 Visual regression and test repair
- agent: build-sonnet-medium
- depends: 13.6
- gate: none

**Build**
- Repair e2e selectors, refresh any screenshot baselines, rerun the accessibility, keyboard, permissions and timing specs, update the prototypes page or retire it.

**Done when**
- `pnpm verify` and `pnpm test:e2e` pass.

## 13.8 Design QA
- agent: build-opus-high
- depends: 13.7
- gate: approval

Compare every screen with the approved direction; fix drift; stop for SGA's look.

## 13.R Phase 13 review
- agent: phase-reviewer
- depends: 13.8
- gate: none

Review for design drift, accessibility, theme default and regressions; tag `phase-13-done`.

---

# Phase 14: Close-out

## 14.1 Update guides
- agent: build-haiku-low
- depends: 13.R
- gate: none

**Build**
- Update `docs/SENATOR-QUICK-START.md`, `docs/ADMIN-HANDBOOK.md`, `docs/HANDOFF.md`, `docs/LAUNCH.md` for finance, minutes, the new environment notes (`MINUTES_MODEL`) and the restyled labels; every label matches the shipped UI.

**Done when**
- Each guide matches the shipped UI labels exactly.

## 10.6 Launch preparation (moved to the end)
- agent: build-sonnet-low
- depends: 14.1
- gate: approval

Already built and committed as `cb98765` (`docs/LAUNCH.md`, production build check). This row stays in the plan only to file the close-out: re-run `pnpm build` and the production checks once against the final code, confirm `docs/LAUNCH.md` still matches, then SGA marks it done.
