# Progress

Maintained by the `/build` orchestrator. Rows are in run order: the orchestrator takes the first `todo` row whose dependencies (in `TASKS.md`) are all `done`.

Statuses: `todo`, `in-progress`, `awaiting-approval`, `done`, `blocked`.

| Task | Title | Agent | Status | Commit | Notes |
|---|---|---|---|---|---|
| 0.1 | Confirm open decisions | human | done | | See DECISIONS.md |
| 0.2 | Scaffold repository and environments | build-haiku-medium | done | 7de3f1d | Needs /opt/homebrew/bin on PATH for supabase |
| 2.1 | Design direction and key-screen prototypes | build-opus-high | done | b1d08f9 | Approval gate |
| 1.1 | Architecture and schema design | build-opus-xhigh | done | 5816483 | |
| 1.2 | Migrations, IDs and changelog | build-sonnet-medium | done | ace8acd | |
| 1.3 | Roles, permissions and Row-Level Security | build-opus-xhigh | done | fb55cf9 | 3.10: confirm Storage uploads work; map SG008/SG009 in db-errors.ts |
| 1.4 | Invitations and accounts | build-sonnet-medium | done | ff8d2e7 | 1.5: demo users on @demo.sga.test. 2.3: delete OPEN_UNTIL_APP_SHELL. 10.6: hosted magic-link template + signup off |
| 1.5 | Seed and demo data | build-haiku-low | done | ab2399d | 1 retry (pgTAP fixture with demo data) |
| 1.R | Phase 1 review | phase-reviewer | done | 82f21ae | Fixes 82f21ae. Nice-to-have: sign_in_check ignores expires_at; invitations insert needs email=member email check; task owner can rewrite whole task (limit to status); documents insert can claim un-attached upload by UUID; proxy.ts signs out on my_access error; invited members' positions count as current (filter members.status=active in 5.2, 6.4) |
| 2.2 | Component library | build-sonnet-medium | done | b28ff78 | |
| 2.3 | App shell and navigation | build-sonnet-medium | done | 3fa6435 | |
| 2.4 | Form engine | build-sonnet-medium | done | a0451b5 | 1 retry (draft lost on fast failed save) |
| 3.1 | Custom fields and configurable lists engine | build-opus-high | done | 2990184 | Demo ids are not RFC 4122: use z.guid() not z.uuid() in schemas (3.6+) |
| 3.2 | Members and committees | build-sonnet-low | done | 5f2bfaa | 1 retry (link-based test). people.spec.ts failed once on first-hit compile timeout, then passed 3x: watch for flake |
| 3.3 | Contacts and Departments directory | build-sonnet-medium | done | e2e2cb7 | 1 retry (e2e reliability; fixed Date.now() prerender in settings/reports layouts). Specs must use distinct demo users |
| 3.4 | Record linking and entity picker | build-sonnet-medium | done | 50452ea | 1 retry (e2e reliability: hydration wait helper e2e/helpers/test.ts, workers:2). New specs import test from ./helpers/test |
| 3.5 | Tasks and follow-ups | build-sonnet-medium | done | 2be67fd | Lists live on /calendar. Initiative/comm pages pass link={{initiativeId}} or {{communicationId}} to AddNextAction |
| 3.6 | Initiative create, edit and abandon | build-sonnet-high | done | 927a5d4 | /initiatives/[ref] is a placeholder for 3.7 (keep AbandonButton and /edit route) |
| 3.7 | Initiative page | build-opus-high | done | 00fc0c0 | Flake seen once: invitations.spec.ts:307 duplicate role=alert on /sign-in (strict mode). Blockers not audited |
| 3.8 | Initiative views | build-sonnet-high | done | ffc9224 | All-initiatives scope offered to Leadership, Executive, Viewer. Only first discontinued status accepts kanban drops. Lists cap at 500 rows |
| 3.9 | Communications log | build-sonnet-high | done | ec79fd4 | Quick-log sheet offered from New menu, lists and record pages. 3.12 panel not yet built |
| 3.10 | Decisions and documents | build-sonnet-medium | done | 56b435d | e2e flakes under load seen: initiative-views kanban (drop tests), initiatives-write, initiative-page, invitations. Suite now ~4-5 min. For 3.R |
| 3.11 | Communication timelines | build-sonnet-medium | done | 8d670a2 | Own spec passes; full suite flakes in initiative-views/initiatives-write under load (stabilization dispatched to build-sonnet-high) |
| 3.12 | "Before you reach out" panel | build-sonnet-high | done | b988add | 500ms asserted as median of 5 picks (single pick flaked under load) |
| 3.13 | Related-record suggestions | build-sonnet-medium | done | df8a11d | outreach.spec 500ms median failed once (1.7s) in a full run, passes 16/16 alone: watch |
| 3.R | Phase 3 review | phase-reviewer | done | bac6548 | 0 must-fix; should-fix batch + initiative-views locator fix applied. Nice-to-have left: outreach.spec median-of-5; members-manager own date format + plain-text invitation status (1.4); timeline newest-first vs SPEC chronological. Load-sensitive e2e (fail occasionally when host load >12): outreach.spec 500ms, people.spec crawl, invitations resend/deactivate and custom-fields add-field (5s server-action notice) |
| 4.1 | +New quick actions | build-opus-high | done | 493895d | outreach.spec 500ms median hit 628ms in a loaded full run (60-200ms alone): measure against a production build in 10.4 |
| 4.2 | Global search and command palette | build-sonnet-high | done | f56efc0 | Notebook entries are never searched (per ARCHITECTURE.md). For 10.2: /sign-in sometimes renders the deactivated-account error as two role=alert elements (seen 3x in invitations.spec:307), likely a real duplicate-announcement bug. e2e/timelines.spec depends on demo ref offsets and dates: fragile if reseeded another day |
| 5.1 | Notifications | build-sonnet-medium | done | 48618ef | private.notify ready for 5.2 (supplies own dedupe keys); pg_cron schedule for /api/jobs/email goes in docs/LAUNCH.md (10.6). Email failures not retried |
| 5.2 | Reminders and escalation | build-sonnet-high | done | 0727f8e | Cron snippet in docs/scheduled-jobs.md (fold into docs/LAUNCH.md in 10.6). Dashboard reads Escalated from reminder_log (escalation row for current period_key) |
| 5.3 | Request an update | build-haiku-medium | done | 6ab7912 | 6.3: render PendingUpdateRequests in My Work (takes requests, viewerId, canEdit) |
| 5.4 | Calendar and calendar feed | build-sonnet-medium | done | b0e1703 | ICS link shown only once (hash stored); Leadership defaults to own items with picker |
| 6.1 | Metrics layer | build-opus-high | done | 421b9ea | e2e timelines.spec + search.spec depend on demo state (refs offset, dates fixed at Oct 30): fix in 10.x so a reseed on any day works. Previous-period uses current status |
| 6.2 | Home Dashboard | build-opus-high | done | 7a5bbaa | dashboard.spec 1s load median hit 1326ms in a loaded full run (360-540ms alone): 10.4 to measure against a production build, with outreach.spec and search.spec timings |
| 6.3 | My Work | build-sonnet-high | done | 566c65f | Senator report has no export yet: review src/server/notebook-privacy.test.ts allow-list when 7.x adds export. Timing specs flake under load: perf-project fix dispatched |
| 6.4 | Committees tab | build-sonnet-medium | done | 1c7725a | 7.1 must call gated public.committee_report_metrics (not private core). Lead of exactly one committee is redirected from /committees (?all=1 shows index) |
| 6.R | Phase 6 review | phase-reviewer | done | 7889a3a | Fixes 7889a3a. Open nice-to-have: timeline newest-first vs SPEC chronological (needs SGA decision); reminder_log visibility means Escalated marks differ by tier (documented); timelines.spec, search.spec and dashboard to=2026-10-30 window depend on demo seed date (10.x) |
| 7.1 | Standard reports | build-sonnet-high | done | 1065d75 | Print-friendly only; exports are 7.3. New /report-records page lists IDs behind each number |
| 7.2 | Custom report builder | build-opus-high | done | 8d002b5 | 7.3 should reuse runReport and private.report_compile. Phone layout: preview sits below Build panel |
| 7.3 | Exports and transition package | build-sonnet-medium | done | 716d7bf | CSV, PDF, initiative PDF, term ZIP + scripts/import-term-export.mjs; see docs/exports.md. Full e2e flaked under host load (other specs); passed on rerun |
| 7.R | Phase 7 review | phase-reviewer | done | 4e61608 | Must-fix fixed (Organization report export gated; committee report export). Should-fix fixed (members/committees CSV, filtered follow-ups). Nice: unprotectCell drops a genuine leading apostrophe on re-import; custom report export sends definition in GET URL; term gate reuses administer. Untested: metric= filter on follow-ups export |
| 8.1 | Settings and administration | build-sonnet-medium | done | 7116cf7 | Autofill switch/limit stored but not enforced until 9.1. deleteListEntry action does not block deleting the default entry (UI only) |
| 9.1 | Autofill a communication from an upload | build-sonnet-medium | done | b6f3288 | API mocked in tests; live accuracy testing on real samples left to SGA after launch. Added public.autofill_gate (log_records). No e2e for autofill |
| 10.1 | End-to-end permission tests | build-sonnet-medium | done | 859cadf | Found+fixed leak: own Senator report needed no capability (migration 34, now own_senator_report). 80-cell matrix spec e2e/permissions.spec.ts. invitations.spec flakes in full runs (5s notice timeouts under load), passes alone |
| 10.2 | Accessibility audit and fixes | build-sonnet-high | done | b02d02e | axe clean light+dark on ~45 pages; keyboard spec for six tasks. Still flaky under full-run load: invitations.spec getByTestId("notice") waits use the 5s default (10.4: raise to 20s); never run two Playwright runs at once (global-setup deletes E2E data) |
| 10.4 | Performance pass | build-sonnet-medium | done | a33e523 | Measured at 5x in scratch DB (docs/performance.md): all far inside budgets; indexes added but made no measurable difference. Page render time not measured (app talks to one stack); recheck against production build in 10.6 |
| 10.5 | Guides | build-haiku-low | done | 5831971 | Docs only; labels spot-checked against source. docs/LAUNCH.md referenced but created in 10.6 |
| 10.3 | Design QA and usability pass | build-opus-high | done | b01c30e | Approval gate. Six tasks timed 2-7s (e2e/usability-timing.spec.ts). Open SGA decision: timeline newest-first vs SPEC "chronological" (asked in usability script) |
| 11.1 | Finance schema, access and audit trail | build-opus-high | done | 9d50d48 | Access = Finance-committee position (any tier, found by slug finance) or Leadership; Treasurer position alone does not grant it. Viewer-tier Finance position cannot attach files or link records (log_records). Closing action with no outcome note uses its note. Main local DB lacks finance statuses (in seed.sql only): load them with a targeted insert in 11.3/11.5, no reseed. 11.4 must add finance statuses to config_list_usage, reassign_config_entry, reorder_config_list, set_config_list_default. Add FIN- to CLAUDE.md record IDs |
| 11.2 | Finance server actions and queries | build-sonnet-medium | done | 7e4dd37 | Queries only unit-tested with mocks, not run against real DB: 11.3 must exercise them end to end. 11.3 should use listFinanceStatuses for pickers and may need finance_request wording in src/lib/changelog.ts. Documents attach target accepts finance_request without adding it to shared RECORD_TYPES |
| 11.3 | Finance tab: list and request page | build-sonnet-medium | done | a486517 | Fix commit a486517 (people spec scoped to Committee list). G F now goes to Finance (Calendar loses that shortcut; ask SGA if another letter is wanted). Full accessibility.spec "any page" tests timed out under load: add /finance to its page list in 11.6. Found and fixed a double dollars-to-cents bug from 11.2 |
| 11.4 | Finance in the rest of the platform | build-sonnet-medium | done | 63af55a | Migrations 38/39 applied to main DB with migration up (no reseed). Finance statuses moved from /settings/lists to /settings/finance. run_reminders rebuilt from migration 28 version. Verified: pnpm verify, finance, finance-platform and settings specs alone |
| 11.5 | Finance demo data | build-haiku-medium | done | 66a8523 | 12 requests, 29 actions in demo.sql. scripts/test-seed.mjs now uses scratch DB sga_test_seed (it previously ran against the main DB). Main DB has no finance demo rows: load via db:seed:demo only if wanted |
| 11.6 | Finance tests: permissions, accessibility, keyboard | build-sonnet-medium | done | 873873b | Matrix finance row tested (permissions 87/87 alone); ROWS_WITHOUT_UI_YET now empty; axe sweep, keyboard, timing (1.9s) pass. communications.spec:230 flake passed alone |
| 11.R | Phase 11 review | phase-reviewer | done | ad7d2ea | No must-fix. 4 should-fix fixed in ad7d2ea (migration 40). Nice-to-have, open: Calendar tooltip still says (G F) for Finance members; Stalled and Withdrawn share the paused glyph; finance CSV amounts are plain cents/100 and stop at 2000 rows silently; clearing the action date gives a date error; documents attached only to a finance request are not found by title in search. Open SGA decisions: confirm Finance access means any Finance-committee position plus Leadership; G F letter; timeline order |
| 12.1 | Minutes storage and extraction service | build-sonnet-high | done | 9dbd5fb | Migration 41 applied to main DB (no reseed). API mocked only; live accuracy left to SGA. 12.3 privacy text: minutes go to Anthropic when processed. 12.2: do not link minutes doc via record_links; created_task_id/created_initiative_id set only on accept. No refusal fallback (refusal = failure, nothing saved) |
| 12.2 | Review and accept screen | build-sonnet-high | done | 88e054e | Migration 42 applied to main DB (no reseed). Tasks have no changelog or committee column: tied to committee by a source line in details and the committee Minutes tab. Fake extraction (src/server/minutes/fake.ts) only with APP_ENV=local and MINUTES_FAKE_EXTRACTION=1 set by playwright.config.ts; a pre-running dev server lacks it. 12.3: e2e re-enables the shared AI switch before uploads (settings.spec toggles it) |
| 12.3 | Minutes in settings, search, exports and reminders | build-sonnet-medium | done | cec75d0 | Migration 43 applied to main DB (no reseed). No reminder/notification job for minutes, only the My Work count and panel (spec said reminders; none in notes). Minutes switch = autofill on AND minutes on |
| 12.4 | Minutes tests | build-sonnet-medium | done | d741291 | Added the missing minutes row to the ARCHITECTURE.md matrix. perf-project timing run not executed (chromium run 2.4s). Harness flagged a Security Test Removal warning; diff checked, nothing removed except a ternary and comment edits |
| 12.R | Phase 12 review | phase-reviewer | done | f0a178b | Must-fix fixed in 97098dc (processMinutes could delete an existing document file; guard is_fresh_own_upload, migration 44). Should-fix fixed in f0a178b (suggestion decision guard, migration 45; storage-read pgTAP). Nice-to-have, open: parallel uploads can overshoot the monthly cap; failed usage-log write lets a call go uncounted; docx zip-bomb guard trusts the header size; duplicate warnings use the unedited title. Open SGA decisions: (1) no way to delete/retract minutes or their file, even for Leadership (stays in every term ZIP); (2) tasks have no committee column so tasks from minutes link to the committee only by a source line in details |
| 14.1 | Update guides | build-haiku-low | done | c6098d9 | Docs only; labels checked against source. Supabase dashboard and Anthropic Console wording not checkable from repo |
| 15.1 | Leadership can remove minutes | build-sonnet-high | done | 51afea9 | Migration 46 applied via builder pnpm db:reset (main DB reseeded). Phone overflow spec failure pre-existing from redesign, see 15.3 |
| 15.2 | Timeline in chronological order | build-sonnet-medium | done | 1841ee2 | Verified: unit, timelines+initiative-page e2e. Full e2e (38.7m): flakes people/settings/update-requests/timelines pass alone; real failures are 3 phone overflows (exports, reports, minutes) -> 15.3. Builder also ran db:reset |
| 15.3 | Fix phone overflow after the redesign | build-sonnet-medium | done | 130c806 | 3 CSS fixes (reports grid min-w-0, PanelHeading wrap, minutes list wrap); 3 specs pass alone |
| 10.6 | Launch preparation | build-sonnet-low | done | cb98765 | Approval gate. Moved to the end 2026-11-05 (work done in cb98765, depends 14.1). Docs only (docs/LAUNCH.md); pnpm build passes. Signed-out /dev and /prototypes in production redirect (307) to sign-in rather than 404; signed-in members get 404. Local .env.local APP_ENV=local leaks into a local next start |
| 16.0 | Check regions and record a baseline | human | awaiting-approval | | Done by SGA, not a builder. Reply `/build approve 16.0` once both regions and the before timings are recorded |
| 16.1 | Update vulnerable dependencies | build-sonnet-low | done | 745ae8a | Built inline, not by a builder. verify (2519 pgTAP) + build pass. e2e: 271 passed, 7 failed; 4 passed alone, 3 were date/seed assumptions, fixed and pass. Perf: 12/13; dashboard 1.0-1.2 s vs 1 s on the dev server with host load 60-80; production build 218 ms, same as before the upgrade (207 ms). Recheck on an idle machine in 16.R. Dev-only left: minimatch 10.2.6 (2 moderate) |
| 16.2 | Stop paying for the network on every request | build-opus-high | done | 4579680 | Built inline. verify passes. Outage of the sign-in service answers 503 instead of signing people out. Full e2e with 16.3 and 16.4: 277 of 290 passed, 3 failed, 10 not run; permissions and timelines pass alone (93/93, test interference), minutes fixed in 16.4 |
| 16.3 | Loading skeletons and an error screen | build-sonnet-medium | done | 03bd299 | Built inline. Skeleton about 0.15 s after a click with responses slowed 1.5 s. e2e as 16.2 |
| 16.4 | One render per write, and lists that agree with the toast | build-opus-high | done | 5bbe159 | Built inline. Slow-connection test: one render per write, no contradictions. Remove minutes keeps its refresh for the screen-reader announcement. Dev-only custom-fields lab left as is. Known: Next sometimes announces the previous page's heading (before this phase too) |
| 16.5 | Next actions on contacts and departments | build-opus-high | done | c9677bd | Built inline. verify (2540 pgTAP), test:seed and export round trip pass; 35 related e2e pass. Reminder and assignment notices for these tasks open the calendar, not the record |
| 16.6 | Date fields | build-sonnet-medium | done | 9115ae6 | Built inline. verify passes; date fields show the year and warn about past due dates |
| 16.7 | Form errors and Escape | build-sonnet-medium | done | ea9af57 | Built inline. verify passes; 60 related e2e pass (one expected text updated) |
| 16.8 | Small usability fixes | build-sonnet-medium | done | 233402f | Built inline. verify passes. Full e2e with 16.9: 290 of 291; the one failure was test interference in timelines, fixed and passes |
| 16.9 | Closed initiatives and the Initiatives default | build-sonnet-high | done | 222463d | Built inline. Migration 20261224000048. verify (2551 pgTAP) passes. The report builder's open_blockers follows the same rule as the dashboard. e2e as 16.8 |
| 16.10 | Reads: show failures, do less | build-sonnet-high | done | 2176583 | Built inline. verify passes. Shared JavaScript 348.6 to 235.9 KB gzipped (docs/performance.md). The bell and logo fail quietly |
| 16.11 | Remove what is no longer needed | build-sonnet-low | done | e77af4e | Built inline. verify, build, test:seed and full e2e (277 of 277) pass. Timed specs: dashboard 1.07 s vs 1 s on the dev server under host load; passes on a production build (search median 198 ms). Recheck on an idle machine in 16.R. formatDateNumeric kept: the date field uses it since 16.6 |
| 16.R | Phase review | phase-reviewer | todo | | Approval gate |

## Log

One line per event, newest last: `YYYY-MM-DD HH:MM · <task> · <what happened>`.
2026-10-30 · 0.2 · dispatched to build-haiku-medium (supabase CLI is at /opt/homebrew/bin, not on default PATH)
2026-10-30 · 0.2 · done, verify + e2e pass (7de3f1d)
2026-10-30 · 2.1 · dispatched to build-opus-high
2026-10-30 · 2.1 · built, verify + e2e pass (381ba02); awaiting SGA approval
2026-10-30 · 1.1 · dispatched to build-opus-xhigh
2026-10-30 · 1.1 · done, verify passes (5816483)
2026-10-30 · 1.2 · dispatched to build-sonnet-medium
2026-10-30 · 1.2 · done, db:reset + verify pass (ace8acd)
2026-10-30 · 1.3 · dispatched to build-opus-xhigh
2026-10-30 · 1.3 · done, verify passes (924 pgTAP) (fb55cf9)
2026-10-30 · 1.4 · dispatched to build-sonnet-medium
2026-10-30 · 1.4 · done, verify + e2e pass (ff8d2e7)
2026-10-30 · 1.5 · dispatched to build-haiku-low
2026-10-30 · 1.5 · done after 1 retry, verify + e2e pass (ab2399d)
2026-10-30 · 1.R · dispatched to phase-reviewer
2026-10-30 · 1.R · review: 0 must-fix, 5 should-fix fixed, verify + e2e + seed check pass (82f21ae); tagged phase-1-done
2026-10-30 · 2.1 · SGA feedback (American date format); dispatched revision to build-opus-high
2026-10-30 · 2.1 · revision done (American dates, src/lib/dates.ts), verify + e2e pass (b1d08f9); still awaiting approval
2026-10-30 · 2.1 · approved by SGA, done
2026-10-30 · 2.2 · dispatched to build-sonnet-medium
2026-10-30 · 2.2 · done, verify + e2e (34) pass (b28ff78)
2026-10-30 · 2.3 · dispatched to build-sonnet-medium
2026-10-30 · 2.3 · done, verify + e2e (42) pass (3fa6435)
2026-10-30 · 2.4 · dispatched to build-sonnet-medium
2026-10-30 · 2.4 · done after 1 retry, verify passes (a0451b5)
2026-10-30 · 3.1 · dispatched to build-opus-high
2026-10-30 · 3.1 · done, verify + e2e (43) pass (2990184)
2026-10-30 · 3.2 · dispatched to build-sonnet-low
2026-10-30 · 3.2 · done after 1 retry, verify + e2e (44) pass (5f2bfaa)
2026-10-30 · 3.3 · dispatched to build-sonnet-medium
2026-10-30 · 3.3 · done after 1 retry, verify + e2e (49, twice) pass (e2e2cb7)
2026-10-30 · 3.4 · dispatched to build-sonnet-medium
2026-10-30 · 3.4 · done after 1 retry, verify + e2e (50, 5 clean runs) pass (50452ea)
2026-10-30 · 3.5 · dispatched to build-sonnet-medium
2026-10-30 · 3.5 · done, verify + e2e (51) pass (2be67fd)
2026-10-30 · 3.6 · dispatched to build-sonnet-high
2026-10-30 · 3.6 · done, verify + e2e (54) pass (927a5d4)
2026-10-30 · 3.7 · dispatched to build-opus-high
2026-10-30 · 3.7 · done, verify + e2e (57) pass (00fc0c0)
2026-10-30 · 3.8 · dispatched to build-sonnet-high
2026-10-30 · 3.8 · done, verify + e2e (66) pass (ffc9224); paused at SGA request before 3.9
2026-10-30 · 3.9 · dispatched to build-sonnet-high
2026-10-30 · 3.9 · done, verify + e2e (74) pass (ec79fd4)
2026-10-30 · 3.10 · dispatched to build-sonnet-medium
2026-10-30 · 3.10 · done, verify + e2e pass 78 (1 of 2 runs had kanban flake) (56b435d)
2026-10-30 · 3.11 · dispatched to build-sonnet-medium
2026-10-30 · 3.11 · done (8d670a2); e2e suite flaky in 3.6\/3.8 specs under load (host load ~14 from other apps); dispatching stabilization fix to build-sonnet-high before 3.12
2026-10-30 · 3.8 · e2e stabilization fix (1208aec): dnd-kit keyboard race, shared fields, own members; verified 5 clean full runs total
2026-10-30 · 3.12 · dispatched to build-sonnet-high
2026-10-30 · 3.12 · done, verify + e2e (83) pass (b988add)
2026-10-30 · 3.13 · dispatched to build-sonnet-medium
2026-10-30 · 3.13 · done, verify + e2e (85) pass (df8a11d)
2026-10-30 · 3.R · dispatched to phase-reviewer
2026-10-30 · 3.R · should-fix batch committed (9ce2229); e2e flake in initiative-views.spec.ts:285 failed 2 of 2 full runs; paused at SGA request before closing 3.R
2026-10-30 · 3.R · done (bac6548), verify passes; e2e 1 clean full run (86) + 1 run with 2 load-related failures (outreach, people); tagged phase-3-done
2026-10-30 · 4.1 · dispatched to build-opus-high
2026-10-31 · 4.1 · done, verify passes; e2e 92 pass twice for builder, one loaded run of mine failed only on known outreach timing spec (493895d)
2026-10-31 · 4.2 · dispatched to build-sonnet-high
2026-10-31 · 4.2 · done, verify passes; builder e2e 101 twice; my run: 1 failure (invitations deactivated duplicate alert, known) (f56efc0)
2026-10-31 · 5.1 · dispatched to build-sonnet-medium
2026-10-31 · 5.1 · done, verify + e2e (104) pass (48618ef)
2026-10-31 · 5.2 · dispatched to build-sonnet-high
2026-10-31 · 5.2 · done, verify + e2e (106) pass (0727f8e)
2026-10-31 · 5.3 · dispatched to build-haiku-medium
2026-10-31 · 5.3 · done, verify + e2e (108) pass (6ab7912)
2026-10-31 · 5.4 · dispatched to build-sonnet-medium
2026-10-31 · 5.4 · done, verify + e2e (113) pass (b0e1703); Phase 5 build tasks complete
2026-10-31 · 6.1 · dispatched to build-opus-high
2026-10-31 · 6.1 · done, verify + e2e (113) pass (421b9ea)
2026-10-31 · 6.2 · dispatched to build-opus-high
2026-10-31 · 6.2 · done, verify passes; builder e2e 124 twice; my run: only the loaded 1s timing spec failed, passes 33\/33 alone (7a5bbaa)
2026-10-31 · 6.3 · dispatched to build-sonnet-high
2026-10-31 · 6.3 · done, verify passes; builder e2e 129 pass; my run failed only on timing specs dashboard 1s and search 300ms (566c65f)
2026-10-31 · 6.2 · timing e2e isolated in a perf project (8f6bd17): pnpm test:e2e now runs chromium (functional) then perf (timing, 1 worker); verified clean (129 + 8)
2026-10-31 · 6.4 · dispatched to build-sonnet-medium
2026-10-31 · 6.4 · done, verify + e2e (135 + 8 perf) pass (1c7725a)
2026-10-31 · 6.R · dispatched to phase-reviewer
2026-10-31 · 6.R · done: 0 must-fix, 3 should-fix + 4 nice-to-have fixed; verify + e2e (136 + 8 perf) pass (7889a3a); tagged phase-6-done
2026-10-31 · 7.1 · dispatched to build-sonnet-high
2026-10-31 · 7.1 · done, verify + e2e (143 + 8 perf) pass (1065d75)
2026-10-31 · 7.2 · dispatched to build-opus-high
2026-10-31 · 7.2 · done (resumed after usage limit), verify + e2e (146 + 8 perf) pass (8d002b5)
2026-10-31 · 7.3 · dispatched to build-sonnet-medium
2026-11-01 · 7.3 · done, verify (497) + e2e (154 incl. perf) pass (716d7bf)
2026-11-01 · 7.R · dispatched to phase-reviewer
2026-11-01 · 7.R · done, fixes verified (4e61608), tagged phase-7-done
2026-11-01 · 8.1 · dispatched to build-sonnet-medium
2026-11-01 · 8.1 · done, verify (497) + e2e (164 + 8 perf) pass (7116cf7)
2026-11-01 · 9.1 · dispatched
2026-11-01 · 9.1 · done, verify (512) + e2e pass (b6f3288; 3 load flakes passed on rerun)
2026-11-01 · 10.1 · dispatched
2026-11-01 · 10.1 · done, verify (512) + e2e (243) pass; 3 invitations load flakes passed on rerun (859cadf)
2026-11-01 · 10.2 · dispatched
2026-11-01 · 10.2 · done, verify (512) + e2e (252) pass; 2 load flakes passed on rerun (b02d02e)
2026-11-01 · 10.4 · dispatched
2026-11-01 · 10.4 · done, verify (512) + e2e (253) pass; 1 load flake passed on rerun (a33e523)
2026-11-01 · 10.5 · dispatched
2026-11-01 · 10.5 · done (5831971)
2026-11-01 · 10.3 · dispatched
2026-11-01 · 10.3 · awaiting-approval, verify (515) + e2e (253 + 3 load flakes pass alone) + perf (10) (b01c30e)
2026-11-01 · 10.3 · approved by SGA
2026-11-01 · FOLLOW-UP (SGA, after launch prep): restyle frontend to JHU brand (https://brand.jhu.edu/resources/download-library/ colors especially), drop generic 'vibe-coded' agent look, light mode must be the default theme. Not yet scheduled; frontend is SGA's area of jurisdiction
2026-11-01 · 10.6 · dispatched
2026-11-01 · 10.6 · awaiting-approval (cb98765)
2026-11-05 · plan · merged phases 11-14 from plan/NEXT-PHASES.md into TASKS.md and PROGRESS.md; 10.6 moved to the end (still awaiting-approval)
2026-11-05 · 11.1 · dispatched to build-opus-high
2026-11-05 · 11.1 · done, verify (518 + 2277 pgTAP) + permissions spec (82) pass (9d50d48)
2026-11-05 · 11.2 · dispatched
2026-11-05 · 11.2 · done, verify (578) pass (7e4dd37)
2026-11-05 · 11.3 · dispatched
2026-11-05 · 11.3 · done (a486517)
2026-11-05 · 11.4 · dispatched
2026-11-05 · 11.4 · done (63af55a)
2026-11-05 · 11.5 · dispatched
2026-11-05 · 11.5 · done (66a8523)
2026-11-05 · 11.6 · dispatched
2026-11-06 · 11.6 · done (873873b)
2026-11-06 · 11.R · dispatched
2026-11-06 · 11.R · done (ad7d2ea), tag phase-11-done
2026-11-06 · 12.1 · dispatched
2026-11-06 · 12.1 · done (9dbd5fb)
2026-11-06 · 12.2 · dispatched
2026-11-06 · SGA confirmed: Finance access = any Finance-committee position plus Leadership; G F stays Finance (Calendar loses it)
2026-11-06 · 12.2 · done (88e054e)
2026-11-06 · 12.3 · dispatched
2026-11-06 · 12.3 · done (cec75d0)
2026-11-06 · 12.4 · dispatched
2026-11-06 · 12.4 · done (d741291)
2026-11-06 · 12.R · dispatched
2026-11-06 · 12.R · done (f0a178b), tag phase-12-done

2026-11-06 · 13.x · removed: SGA redesigned the interface in another session; phase 13 dropped, 14.1 now depends on 12.R
2026-11-06 · 14.1 · dispatched (redesign merged into build: 0a8d1e8, 820760c)
2026-11-06 · 14.1 · done (c6098d9)
2026-11-06 · 10.6 · production build re-run on final code: passes; awaiting SGA approval
2026-11-06 · 15.x · added from SGA decisions: remove minutes (Leadership), timeline chronological; 10.6 reopened to follow them
2026-11-06 · 15.1 · done (51afea9)
2026-11-06 · 15.2 · dispatched
2026-11-06 · 15.2 · done (1841ee2)
2026-11-06 · 15.3 · dispatched
2026-11-06 · 15.3 · done (130c806)
2026-11-06 · 10.6 · production build re-run on final code; awaiting SGA approval
2026-11-06 · 10.6 · approved by SGA, done
2026-12-24 · plan · added phase 16 (overhaul) and D12 to D14, approved by SGA; 16.0 is a human task
2026-12-24 · 16.1 · done (745ae8a)
2026-12-24 · 16.2 · built (8ec4bcf), verifying e2e
2026-12-24 · 16.2 · done (4579680)
2026-12-24 · 16.3 · done (03bd299)
2026-12-24 · 16.4 · done (5bbe159)
2026-12-24 · 16.5 · done (c9677bd)
2026-12-24 · 16.6 · done (9115ae6)
2026-12-24 · 16.7 · done (ea9af57)
2026-12-24 · 16.8 · done (233402f)
2026-12-24 · 16.9 · done (222463d)
2026-12-24 · 16.10 · done (2176583)
2026-12-24 · 16.11 · done (e77af4e)
2026-12-24 · fix · end-of-term export lost custom field choices and could not be re-imported (from 7.3)
