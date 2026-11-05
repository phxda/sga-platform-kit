# Tasks

The build, in order. The `/build` orchestrator reads this file; builders read only their own task's section.

Each task has:
- **agent**: the subagent in `.claude/agents/` that does it (sets the model and effort).
- **depends**: tasks that must be `done` first.
- **gate**: `none`, or `approval` (after the task's work is finished, a person must approve before anything that depends on it starts).

Every task also has to leave `pnpm verify` passing, commit as `task <id>: <title>`, and stay within the spec plus `DECISIONS.md`. Sections are separated by `## <id>` headings so a builder can find its own.

---

# Phase 0: Setup

## 0.1 Confirm open decisions
- agent: human
- depends: none
- gate: none

Done. Answers are in `plan/DECISIONS.md`.

## 0.2 Scaffold repository and environments
- agent: build-haiku-medium
- depends: 0.1
- gate: none

**Build**
- Next.js (App Router, `src/` directory, TypeScript strict, ESLint), Tailwind, pnpm. The repo root already has `CLAUDE.md`, `plan/` and `.claude/`: scaffold into a temporary subfolder, move the files up, and do not overwrite those three.
- `supabase init`; local stack runs through Docker (`supabase start`).
- `.env.example` listing every variable the plan uses: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL`, `APP_ENV` (`local` | `preview` | `production`), `RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET`, `ANTHROPIC_API_KEY`, `AUTOFILL_MONTHLY_LIMIT`. A script that writes `.env.local` from `supabase status` output for local dev.
- Prettier, Vitest + Testing Library, Playwright, pgTAP tests run by `supabase test db`.
- `package.json` scripts: `dev`, `build`, `lint`, `typecheck`, `test`, `test:db`, `test:e2e`, `verify` (= lint + typecheck + test + test:db), `db:reset`, `db:seed`, `db:seed:demo`, `db:types`.
- Folder skeleton from the Conventions in `CLAUDE.md`.
- Email in local dev goes to the console (and Supabase's local mail viewer for auth emails); no real sending without `RESEND_API_KEY`.
- A GitHub Actions workflow running `verify` and `test:e2e` (it activates only if the repo is pushed later).
- `.gitignore` covers `.env*` except `.env.example`.

**Done when**
- From a fresh clone: `pnpm i`, `supabase start`, `pnpm dev` serves the app.
- `pnpm verify` passes, with one trivial test of each kind (unit, pgTAP) present and passing; `pnpm test:e2e` runs one smoke test.

---

# Phase 1: Foundations

## 1.1 Architecture and schema design
- agent: build-opus-xhigh
- depends: 0.2
- gate: none

**Build**
- `ARCHITECTURE.md` at the repo root, starting from `plan/ARCHITECTURE-BRIEF.md` and `plan/DECISIONS.md`: every table, column, type, constraint and index; RLS approach; folder structure; patterns for Server Actions, queries and Zod schemas; the shared filter contract; metric definitions; the final access matrix.
- `supabase/schema-design.sql`: the full schema as SQL, for 1.2 to turn into migrations (not applied by this task).
- Must cover: positions, tiers and member positions (D1); invitations (D5); status kinds and the outcome rule; readable IDs; owners (member or committee, lead or supporter); tasks; communications with participants, responses and commitments; contacts and departments with relationship owners; decisions; documents; record links; progress updates; blockers; update requests; notebook (personal and shared); notifications and reminder log; custom field definitions and values; saved reports; settings (reminders from D6, branding from D8, autofill flag from D11); terms; audit log.

**Done when**
- `ARCHITECTURE.md` has a table mapping every field in `SPEC.md`'s Initiative, Communication and Contact sections to a column.
- `ARCHITECTURE.md` has an example SQL query answering each of the spec's five guiding questions.
- Each decision D1–D11 is reflected and cited where it applies.

## 1.2 Migrations, IDs and changelog
- agent: build-sonnet-medium
- depends: 1.1
- gate: none

**Build**
- Turn `supabase/schema-design.sql` into ordered migrations; generate TypeScript types (`pnpm db:types`).
- Per-type sequences and triggers filling readable refs (`INI-0042` and so on).
- Audit triggers on initiatives and communications recording field, old value, new value, actor, time.
- The outcome rule: entering a `done` or `discontinued` kind without outcome and explanation fails.

**Done when**
- `pnpm db:reset` applies all migrations from zero.
- pgTAP tests prove: refs are generated and unique; the audit log records an edit; completing without an outcome fails.

## 1.3 Roles, permissions and Row-Level Security
- agent: build-opus-xhigh
- depends: 1.2
- gate: none

**Build**
- Tiers and capabilities from the access matrix in `ARCHITECTURE.md`, in one place in code (`src/lib/permissions.ts`) and mirrored by SQL helper functions (for example `has_capability(text)`, `is_committee_lead(committee_id)`). Effective access is the union over a member's current positions.
- RLS on every table. Key rules: Senators and Leadership create initiatives; abandon only one's own originated initiative (Leadership any); Calendar and tasks scoped to own items except Leadership; personal notebook owner-only by every route; Reports, Settings, positions and invitations Leadership-only.
- Storage policies for documents that mirror the record they're attached to.
- Changing a position's tier takes effect without a deploy.

**Done when**
- pgTAP tests cover every cell of the access matrix for every tier, including negative cases (a Senator editing an initiative they don't own fails; a Leadership user reading someone's personal notebook fails).
- A test proves moving a position to another tier changes that member's access immediately.

## 1.4 Invitations and accounts
- agent: build-sonnet-medium
- depends: 1.3
- gate: none

**Build**
- Invite-only (D5): Leadership enters an email and picks positions (committee for chair and vice chair, class year for class senator). The invite email contains a magic link. Invitations expire after 14 days and can be resent or revoked.
- Sign-in by magic link. An email without an accepted invitation is refused with: "This email doesn't have an invitation. Ask an SGA administrator to invite you."
- First sign-in: confirm name and preferred name.
- Deactivating a member blocks sign-in and keeps all their records and authorship.
- A dev-only sign-in shortcut for seeded demo users so tests can sign in as any tier. It must only work when `APP_ENV=local`, and a test must prove it is unreachable otherwise.

**Done when**
- Playwright: invite → accept → user lands with exactly their positions' access.
- An uninvited email is refused; an expired invite fails with a clear message; a deactivated member can't sign in.

## 1.5 Seed and demo data
- agent: build-haiku-low
- depends: 1.2
- gate: none

**Build**
- Production seed (`pnpm db:seed`): the seven committees plus Executive; positions and default tiers from `DECISIONS.md` D1; default statuses with kinds; outcomes; categories; communication channels and statuses; settings defaults from D6, D8 (empty logo, so the placeholder shows) and D11 (autofill off).
- Demo seed (`pnpm db:seed:demo`, local only): about 40 initiatives across every status, 120 communications, 30 departments and offices (include Dining Services, Office of the Registrar, Student Health and Wellness), 60 contacts, overdue items, open blockers, and at least one demo user per tier with known emails for the dev sign-in shortcut. Names are clearly fictional.

**Done when**
- Both seeds run twice in a row without errors or duplicates.
- Every metric in the brief's metric table has non-zero demo data.

## 1.R Phase 1 review
- agent: phase-reviewer
- depends: 1.3, 1.4, 1.5
- gate: none

Review everything committed since the start of the build against `ARCHITECTURE.md`, `DECISIONS.md` and tasks 1.1–1.5. Focus on RLS gaps and schema problems that would be expensive to fix later.

---

# Phase 2: Design system and app shell

## 2.1 Design direction and key-screen prototypes
- agent: build-opus-high
- depends: 0.2
- gate: approval

**Build**
- From `plan/DESIGN-BRIEF.md`: `src/styles/tokens.css` (light and dark), Tailwind theme mapped to tokens, fonts via `next/font`, status glyph SVG components, the `Logo` component with the "SGA LOGO" placeholder.
- `DESIGN.md` at the repo root: the rules, do and don't examples, and the component inventory for 2.2.
- Static, high-fidelity prototypes using demo-like content (no lorem ipsum) at `/prototypes/dashboard`, `/prototypes/initiative` and `/prototypes/quick-log`, each correct at 1440px and 375px wide, in both themes.

**Done when**
- A script checks every text/background token pair for WCAG AA contrast in both themes, and it passes.
- The three prototype pages render without console errors.
- Then stop for approval: a person reviews the prototypes (`pnpm dev`, then open `/prototypes/...`).

## 2.2 Component library
- agent: build-sonnet-medium
- depends: 2.1
- gate: none

**Build**
- On Radix primitives and the 2.1 tokens: Button, IconButton, TextField, TextArea, Select, Combobox, MemberOrCommitteePicker, DatePicker, Checkbox, Tabs, Sheet, Dialog, Toast with Undo, Tooltip with shortcut hint, StatusBadge (glyph + label), OutcomeBadge, RecordRef (copyable ID), PersonChip, DataTable shell, EmptyState, Skeleton, Avatar.
- `/dev/components` showing every component in every state, both themes (local only).

**Done when**
- Every component is keyboard operable with visible focus and has an accessible name; an axe check on `/dev/components` has no serious issues.
- Components match the 2.1 prototypes.

## 2.3 App shell and navigation
- agent: build-sonnet-medium
- depends: 2.2, 1.4
- gate: none

**Build**
- Desktop sidebar with the eight tabs in spec order, collapsible, hiding tabs the user can't access; `Logo` at the top. Top bar with search trigger, +New, notifications bell, account menu (My Work, profile, sign out).
- Phone bottom bar: Home, Initiatives, +New, Calendar, More.
- Route guards from the capability map; a plain "You don't have access to this page" screen for forbidden URLs.

**Done when**
- Playwright, signed in as each demo tier, sees exactly that tier's tabs; forbidden URLs show the access page.
- No horizontal scrolling at 375px.

## 2.4 Form engine
- agent: build-sonnet-medium
- depends: 2.2
- gate: none

**Build**
- A form wrapper every create and edit form uses: local draft autosave keyed by form and record, restore on reopen, "Draft saved" indicator, unsaved-changes guard, inline validation from the shared Zod schema, `⌘Enter` to submit, optimistic save with Undo, clear error with input kept on failure.

**Done when**
- Tests prove: closing a half-filled form and reopening it restores the draft; a failed save keeps the input and shows the error.

---

# Phase 3: Core records

## 3.1 Custom fields and configurable lists engine
- agent: build-opus-high
- depends: 1.R, 2.4
- gate: none

**Build**
- Field types: short text, long text, number, date, single select, multi-select, member, checkbox, URL. Required flag, help text, order, entity.
- One renderer used by forms, detail pages, table columns, filters and the report builder, so a field added in Settings appears everywhere without code changes.
- The same engine manages editable lists: statuses (with kind), outcomes, categories, channels, communication statuses.

**Done when**
- Adding a field definition through the server API makes it appear in the initiative form, initiative page, table column picker and filters with no deploy (tested).

## 3.2 Members and committees
- agent: build-sonnet-low
- depends: 2.3
- gate: none

**Build**
- Member profile pages: name, positions (with committee and class year), liaison roles, initiatives led and supported.
- Committee pages (basic): members with Chair and Vice Chair marked. The full Committees tab is 6.4.

**Done when**
- Every demo member and committee has a page reachable by link, with chairs and vice chairs marked.

## 3.3 Contacts and Departments directory
- agent: build-sonnet-medium
- depends: 2.3, 3.1
- gate: none

**Build**
- Searchable, filterable directory of departments, offices, administrators, student organizations and external stakeholders.
- Contact page with every spec field: name and title, department or organization, official contact information (copyable text), subject areas, associated initiatives, communication history, outstanding requests and commitments, last interaction date, relationship owner with role label (for example Student Services Liaison), notes and documents.
- Department page with the same pattern plus its contacts.

**Done when**
- Adding a contact takes under 20 seconds in a timed Playwright run.
- Last interaction date updates automatically when a communication is logged.

## 3.4 Record linking and entity picker
- agent: build-sonnet-medium
- depends: 2.2, 1.R
- gate: none

**Build**
- Links between any two records (initiative, communication, decision, document, contact, department), shown on both records.
- A reusable "Link records" picker with type filter, search, and ID paste (`COM-0108` resolves directly).

**Done when**
- Linking from either side shows the link on both pages; removing it removes both (tested).

## 3.5 Tasks and follow-ups
- agent: build-sonnet-medium
- depends: 3.4
- gate: none

**Build**
- One task model for next actions and follow-ups: owner, due date, status, optional linked initiative or communication.
- Upcoming, Overdue and Completed lists; own items for everyone, everyone's for Leadership.
- Inline "Add next action" usable from any record.

**Done when**
- A task created from an initiative and one from a communication both appear in the owner's Upcoming list and become Overdue the day after their due date (tested with a fixed clock).

## 3.6 Initiative create, edit and abandon
- agent: build-sonnet-high
- depends: 3.1, 3.4
- gate: none

**Build**
- Create form with only the spec's required fields up front: title, description and objectives, originating member (defaults to me), lead (member or committee), target completion date, status (defaults to Proposed), category (committee or Other). Optional fields behind "Add details."
- SMART guidance as short helper text beside fields (specific objective, how you'll know it worked, realistic scope, which area it serves, a date), not extra required fields.
- Create allowed for Senator, Committee Lead and Leadership tiers only (D2).
- "Delete" is **Abandon** (D7): available to the originating member on their own initiatives (Leadership on any); asks for a short reason; sets the Abandoned / Discontinued status with outcome and explanation. Never hard-deletes.

**Done when**
- A Senator creates an initiative in under a minute (timed Playwright run); Viewer and Executive tiers don't see the option and the server rejects it.
- Abandoning someone else's initiative as a Senator fails; abandoning your own requires a reason and leaves the record visible as Abandoned.
- Moving to Completed asks for outcome and explanation.

## 3.7 Initiative page
- agent: build-opus-high
- depends: 3.6, 3.5
- gate: none

**Build**
- Header: copyable ID, title, status, outcome, lead, supporters, target date, days since last update.
- "Post update" composer at the top: one text box, status selector, optional next action. Saves in one step and updates the progress summary.
- Sections: progress summary; next actions with owners and deadlines; blockers and support needed (with a "needs Leadership attention" flag); related departments and contacts; linked communications and initiatives; notes; documents; outcome and explanation; lessons learned; handoff notes; custom fields. All editable in place by people allowed to edit.
- Changelog tab from the audit log, in plain language ("Maya changed status from Planned to In Progress").

**Done when**
- Posting a routine update takes under 30 seconds (timed Playwright run).
- Every spec initiative field is visible and editable in place; the page is correct at 375px.

## 3.8 Initiative views
- agent: build-sonnet-high
- depends: 3.6
- gate: none

**Build**
- Table: sortable, column chooser including custom fields, the shared filter bar, state in the URL.
- Kanban by status: drag between columns (dropping on a done or discontinued column opens the outcome prompt). Scope switch: Led by me, Involving me, My committee (Committee Leads), and every filter (Leadership).
- Recently Completed: everyone's completed and abandoned initiatives, newest first, outcome shown.

**Done when**
- All three views share filters; the kanban works by keyboard as well as drag; phones get a grouped list instead of columns.

## 3.9 Communications log
- agent: build-sonnet-high
- depends: 3.3, 3.4, 3.5
- gate: none

**Build**
- Quick form with the five-field default from the design brief. "Add details" reveals: members involved, questions or requests raised, commitments by either party (rows: party, description, due date), next action, follow-up deadline (creates a follow-up task), link to the original email or notes.
- Response capture: what was said, by whom, when. Marking Closed requires outcome and closure notes.
- Communications list with the shared filters, and a detail page. Linking through 3.4.

**Done when**
- Logging a routine email takes under 30 seconds (timed Playwright run).
- A follow-up deadline creates a task for the owner; outstanding commitments appear on the contact's page.

## 3.10 Decisions and documents
- agent: build-sonnet-medium
- depends: 3.4
- gate: none

**Build**
- Decision record: title, date, decided by, description, linked records.
- Documents: upload (PDF, images, Office files; size limit in settings) or paste a link; attach to any record; preview for PDFs and images.

**Done when**
- A document attached to an initiative is readable by exactly the people who can see that initiative (pgTAP + Playwright).

## 3.11 Communication timelines
- agent: build-sonnet-medium
- depends: 3.7, 3.9
- gate: none

**Build**
- A timeline component: interactions in date order with channel, responsible member, summary, and follow-up status as glyph and text.
- Placed on department, contact and initiative pages.

**Done when**
- The demo Dining Services department shows its full history with responsible members and follow-up states visible without opening any record.

## 3.12 "Before you reach out" panel
- agent: build-sonnet-high
- depends: 3.9
- gate: none

**Build**
- On department and contact pages, and in the communication form as soon as a contact or department is chosen: who from SGA has talked to them (with institutional roles such as Student Services liaison), topics discussed, associated initiatives, latest response, outstanding commitments, current relationship owner.

**Done when**
- Picking a contact in the log form shows the panel within 500ms on demo data without leaving the form.

## 3.13 Related-record suggestions
- agent: build-sonnet-medium
- depends: 3.9
- gate: none

**Build**
- While logging a communication, suggest possibly related initiatives and earlier communications (trigram similarity on subject and summary, plus open initiatives linked to the chosen department). One tap links a suggestion.

**Done when**
- Logging a demo email about dining hours suggests the demo dining initiative; suggestions load asynchronously and never block the form.

## 3.R Phase 3 review
- agent: phase-reviewer
- depends: 3.7, 3.8, 3.10, 3.11, 3.12, 3.13
- gate: none

Review the diff since tag `phase-1-done` against tasks 2.x and 3.x, `DESIGN.md` and the access matrix. Focus on permission leaks in new queries, design drift from the prototypes, and spec fields that are missing.

---

# Phase 4: Speed layer

## 4.1 +New quick actions
- agent: build-opus-high
- depends: 3.R
- gate: none

**Build**
- +New on every page. Menu: New initiative, Log communication, Add contact, Record decision (the spec's four), plus Post update, Add follow-up, Record meeting outcome (communication with channel Meeting preselected), Upload or link document.
- Each opens its form in a sheet, pre-linked to the record on screen. Keyboard: `N` then a letter. Options the user's tier can't use are hidden.

**Done when**
- Each of the spec's six common tasks is reachable in two taps from any page.
- Timed Playwright runs of routine versions all finish under 30 seconds.

## 4.2 Global search and command palette
- agent: build-sonnet-high
- depends: 3.R
- gate: none

**Build**
- Full-text columns and trigram indexes across members, committees, initiatives, communications, departments, contacts, decisions and documents. One database function returns grouped, ranked results the user may see.
- `⌘K` palette from every page: grouped results, ID jump (`INI-0042`), recent items, and actions ("Log communication").

**Done when**
- Results return in under 300ms on demo data; typos still match names.
- A test proves no one sees another member's personal notebook in results.

---

# Phase 5: Follow-through

## 5.1 Notifications
- agent: build-sonnet-medium
- depends: 1.4, 3.5
- gate: none

**Build**
- Events: assigned to an initiative or task; update requested; follow-up due soon or overdue; status changed on an initiative I lead or support; item escalated.
- In-app notification center with unread count; email through Resend (console in local dev); per-user preferences for which events also send email.

**Done when**
- Each event creates one in-app notification and, if enabled, one email linking to the record (tested).

## 5.2 Reminders and escalation
- agent: build-sonnet-high
- depends: 5.1, 3.7
- gate: none

**Build**
- The daily job from the brief's reminder diagram, idempotent, using Settings > Reminders values (D6): overdue-after days, one reminder to the owner, escalation delay, escalation recipient positions (default Vice President and POTS).
- Writes overdue flags that the dashboard and reports read, and a `reminder_log` row for every reminder and escalation.
- Scheduled with `pg_cron` (or a route protected by `CRON_SECRET` if 1.1 chose that).

**Done when**
- Tests with a fixed clock prove: the owner is reminded exactly once per overdue period; escalation goes to the holders of the configured positions after the delay; changing a setting changes behavior with no deploy; running the job twice in a day sends nothing new.

## 5.3 Request an update
- agent: build-haiku-medium
- depends: 5.1, 3.7
- gate: none

**Build**
- "Request update" on initiative pages for Committee Leads (own committee) and Leadership. Notifies the lead, appears in their My Work, resolves when they post an update.

**Done when**
- The request shows as pending to the requester and clears automatically on the next update (tested).

## 5.4 Calendar and calendar feed
- agent: build-sonnet-medium
- depends: 3.5, 3.9
- gate: none

**Build**
- Month, week and agenda views of task and follow-up deadlines, initiative target dates and logged meetings. Own items for everyone; Leadership can view anyone's or all.
- A private ICS subscription link per user (D10), with "reset link".

**Done when**
- A follow-up created in the communication form appears on the calendar and in the ICS output (tested by parsing the feed).

---

# Phase 6: Dashboards and workspaces

## 6.1 Metrics layer
- agent: build-opus-high
- depends: 5.2, 3.8
- gate: none

**Build**
- SQL views and functions computing every dashboard and report number, all taking the shared filter contract. Use the metric definitions in `ARCHITECTURE.md`.
- Every card query also returns the matching record IDs.

**Done when**
- Unit tests over fixed fixtures check each metric under each filter.
- Each card's count equals the length of the list it opens (tested).

## 6.2 Home Dashboard
- agent: build-opus-high
- depends: 6.1
- gate: none

**Build**
- Layout from the design brief: filter bar; seven clickable summary cards with change vs. previous period; status distribution (labeled stacked bar with glyphs) and outcome distribution, both clickable; "Needs attention" grouped by the spec's five types with direct actions (Request update, Assign owner); recently completed and upcoming deadlines.

**Done when**
- Signed in as Leadership, "what's stuck and who owns it" is answerable without opening a record.
- Loads in under 1 second on demo data; matches the approved prototype at 1440px and 375px.

## 6.3 My Work
- agent: build-sonnet-high
- depends: 6.1, 5.3, 4.1
- gate: none

**Build**
- Assigned initiatives, editable next actions, upcoming deadlines, overdue follow-ups, recent communications, update requests, inline quick-log bar.
- Notebook with Personal (owner only) and Shared (visible to Leadership) tabs, autosaved.
- The member's own Senator report (D4), built on 6.1.

**Done when**
- A Leadership account cannot read anyone's Personal notebook through the page, search, or any export (tested).
- A demo Senator's overdue items can all be resolved from this page.

## 6.4 Committees tab
- agent: build-sonnet-medium
- depends: 6.1, 3.2
- gate: none

**Build**
- Index of the seven committees plus Executive, with active and overdue counts.
- Committee page: members with Chair and Vice Chair marked, initiatives (table or board), communications, and for Committee Leads: assignments and the committee report (D4).

**Done when**
- A Committee Lead lands on their committee scope by default and can generate its report there; other Senators can view but not generate it.

## 6.R Phase 6 review
- agent: phase-reviewer
- depends: 4.1, 4.2, 5.4, 6.2, 6.3, 6.4
- gate: none

Review the diff since tag `phase-3-done`. Focus on metric correctness against the definitions, notebook privacy, reminder idempotency, and dashboard fidelity to the prototype.

---

# Phase 7: Reports

## 7.1 Standard reports
- agent: build-sonnet-high
- depends: 6.R
- gate: none

**Build**
- **Organization:** portfolio by status; created, completed and abandoned in a period; completion and outcome distributions; by committee and policy area; overdue updates; average time from start to close.
- **Senator:** initiatives led, initiatives supported, current workload, completed with outcomes, abandoned with reasons, communications logged, follow-ups completed, outstanding tasks, progress updates submitted, contributions to collaborative initiatives. Led and supported always shown separately.
- **Committee:** active, completed with outcomes, workload by member, outstanding actions, cross-committee collaborations, external communications, progress against committee goals (as defined in `ARCHITECTURE.md`).

**Done when**
- Every number comes from 6.1 and matches the dashboard for the same filters (tested).

## 7.2 Custom report builder
- agent: build-opus-high
- depends: 6.R, 3.1
- gate: none

**Build**
- Choose: records (initiatives, communications, tasks, members, committees, departments), fields or metrics (including custom fields), filters and date range, grouping, chart or table, sorting and display. Live preview.
- Compile a whitelisted definition to SQL on the server under the user's session; never accept SQL from the browser.
- Save, rename, reopen reports.

**Done when**
- Each standard report from 7.1 can be rebuilt in the builder with matching numbers (tested for at least three).
- A fuzz test of report definitions can't read data outside the user's permissions.

## 7.3 Exports and transition package
- agent: build-sonnet-medium
- depends: 7.1
- gate: none

**Build**
- CSV export for every table and report; PDF summary for any report (logo from settings).
- Initiative PDF: full history, communications, decisions, outcome, lessons learned, handoff notes.
- End-of-term export for Leadership: a ZIP of CSVs for all records plus attached documents.

**Done when**
- A test re-imports the term export into a blank local database and record counts match.
- Exports never include personal notebook entries (tested).

## 7.R Phase 7 review
- agent: phase-reviewer
- depends: 7.2, 7.3
- gate: none

Review the diff since tag `phase-6-done`. Focus on the report builder's SQL safety and export permissions.

---

# Phase 8: Administration

## 8.1 Settings and administration
- agent: build-sonnet-medium
- depends: 7.R
- gate: none

**Build**
- **Members and positions:** send, resend and revoke invitations; assign and remove positions (with committee or class year); create positions and set their tier; deactivate members.
- **Lists and fields:** statuses (add, rename, reorder, map to kind; can't delete one in use, offer reassignment), outcomes, categories, channels, communication statuses, custom fields.
- **Reminders:** overdue-after days, escalation delay, escalation recipient positions (D6).
- **Branding:** upload the logo (replaces the placeholder everywhere).
- **Autofill:** on/off switch, monthly upload limit, and this month's usage (D11).
- Leadership-only.

**Done when**
- Changes in each section take effect without a deploy (tested per section).
- Non-Leadership tiers can't reach any of it.

---

# Phase 9: Screenshot and PDF autofill

## 9.1 Autofill a communication from an upload
- agent: build-sonnet-medium
- depends: 3.9, 8.1
- gate: none

**Build**
- In the communication form, "Fill from screenshot or PDF": the server sends the file to the Claude API (model `claude-haiku-5-5`, official `@anthropic-ai/sdk`, structured output matching the communication schema) and fills the form for the user to check. Nothing saves without the person confirming.
- Hidden unless the autofill setting is on and `ANTHROPIC_API_KEY` is set. Refuses with a clear message once `AUTOFILL_MONTHLY_LIMIT` uploads have been used this month. Logs each call's token usage for the Settings usage display.
- Before writing the API code, read the `claude-api` skill if available; use its current request shapes rather than memory.

**Done when**
- With the API mocked: a sample email fills contact, date, subject and summary; a failure leaves the form empty and usable; the limit is enforced; the button is hidden when off.
- Live accuracy testing on real samples is left to SGA after launch (note this in the task report).

---

# Phase 10: Hardening and launch

## 10.1 End-to-end permission tests
- agent: build-sonnet-medium
- depends: 9.1
- gate: none

**Build**
- Playwright suite signing in as each demo tier and checking every access-matrix row through the UI: tabs, direct URLs, +New options, search results, exports.

**Done when**
- The suite passes and every matrix cell has a test.

## 10.2 Accessibility audit and fixes
- agent: build-sonnet-high
- depends: 9.1
- gate: none

**Build**
- WCAG 2.2 AA: axe on every page; keyboard pass on the six common tasks; contrast in both themes; status never by color alone; reduced motion respected. Fix what fails.

**Done when**
- axe reports no serious or critical issues on any page; the six common tasks complete by keyboard alone (Playwright).

## 10.4 Performance pass
- agent: build-sonnet-medium
- depends: 9.1
- gate: none

**Build**
- Seed 5× demo data locally; check query plans for search, filters, dashboard, reports; add indexes; paginate long lists.

**Done when**
- At 5× data: dashboard under 1s, search under 300ms, filtered lists under 500ms (measured and recorded in the task report).

## 10.5 Guides
- agent: build-haiku-low
- depends: 8.1
- gate: none

**Build**
- `docs/SENATOR-QUICK-START.md` (one page), `docs/ADMIN-HANDBOOK.md` (invitations, positions, settings, reminders, branding, autofill, end-of-term export), `docs/HANDOFF.md` for the next administration (accounts per D9, exports, starting a new term).

**Done when**
- Each guide matches the shipped UI labels exactly.

## 10.3 Design QA and usability pass
- agent: build-opus-high
- depends: 10.2
- gate: approval

**Build**
- Compare every screen with `DESIGN.md` and the approved prototypes; fix drift in spacing, type, empty states and phone layouts.
- Time the six common tasks in Playwright; simplify anything over 30 seconds.
- Write `docs/USABILITY-SESSION.md`: a 30-minute script for SGA to run with three to five senators, with the six tasks and what to note.

**Done when**
- All six timed tasks are under 30 seconds.
- Then stop for approval: SGA runs the usability session and reports what to fix.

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
- agent: human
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

---

## 10.6 Launch preparation
- agent: build-sonnet-low
- depends: 14.1
- gate: approval

**Build**
- `docs/LAUNCH.md`: step-by-step for a person using the shared SGA account (D9): create the Supabase and Vercel projects, set environment variables, apply migrations, run the production seed only, verify the Resend domain, schedule the job, set up daily backups and a restore test, send the first Leadership invitations.
- Confirm `pnpm build` succeeds with production settings and that the dev sign-in shortcut and demo seed are unreachable in that build.
- Do not create accounts, push, or deploy.

**Done when**
- `docs/LAUNCH.md` is complete and the production build check passes.
- Then stop for approval: SGA's people carry out the launch.

Moved to the end on 2026-11-05 at SGA's request. The work was built and committed earlier (`cb98765`); this row only files the close-out. Re-run the production build checks once against the final code and confirm `docs/LAUNCH.md` still matches (it must cover finance, minutes and `MINUTES_MODEL`) before SGA marks it done.
