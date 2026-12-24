# Phase 16: Overhaul (background)

Audited and approved by SGA on 2026-12-24. The tasks are in `TASKS.md` (Phase 16) and their status is in `PROGRESS.md`. This file keeps the evidence behind them.

## What the audit found

The codebase is in better shape than the symptoms suggest: no unused files, few unused exports, and lint and typecheck are clean. The slowness has four specific causes. The rest is a list of contained fixes.

### Why it is slow

| Cause | Evidence |
|---|---|
| Up to 7 network round trips, one after another, before a full page load starts its own reads | `src/proxy.ts` makes 2 (`getUser`, `my_access`). `src/app/(app)/layout.tsx` then makes 5 in sequence: `getUser`, `members`, `my_access`, notifications, logo. |
| Each round trip looks expensive | A badly signed token costs one auth call and takes 180-450 ms. Database functions take 3-57 ms (`docs/performance.md`), so time is going to the network. Vercel and Supabase may be in different regions; not checkable from the repo. |
| The blank screen is written into the pages | 36 files under `src/app/(app)` use `<Suspense fallback={null}>`. Adding `loading.tsx` alone would not fix it: the inner empty fallback would still replace the skeleton. |
| Most writes ask for the page twice | Actions call `revalidatePath`, which already returns the refreshed page, and then the client calls `router.refresh()` (36 calls in 25 files). |

### Corrections to the feedback

- **Contact next actions:** affects every contact and every department, not only archived ones. `tasks` has no contact or department column, so the link is never saved, and the panel on those pages never lists tasks.
- **Dashboard prefetches:** each one is slow because it runs the proxy's two network calls. Fix the proxy first. Keep prefetch on the sidebar, because it is what lets a skeleton appear instantly.
- **Record decision:** both missing fields are marked inline. The message beside the button names only the first, which reads as one at a time.
- **Date placeholder:** it is the fixed text "Fri, Nov 6", not yesterday's date.
- **Unresolved blockers:** also happens for completed initiatives, not only abandoned ones.

### Found in addition

1. **Date fields can silently change the year.** A 2020-01-01 value shows as "Wed, Jan 1". Editing it to "Wed, Jan 2" saves 2026-01-02 (reproduced).
2. **A database hiccup signs people out.** `src/proxy.ts` treats a failed `my_access` call as "not a member" and ends the session.
3. **Failed reads look like empty lists.** 66 reads in `src/server/queries` drop the error and 32 check it. There is no `error.tsx` anywhere.
4. **Next.js 16.4.3 has published advisories**, fixed in 16.4.5. All are moderate; one concerns Cache Components, which this app uses. The critical and high ones are in development tools (`vite`, `cross-spawn`, `parse5`).
5. **Every signed-in page downloads about 210 KB (gzipped) of shared JavaScript.** 67 KB of it is the Supabase browser client, needed only to upload a file.

## Decisions

SGA accepted all three recommendations: D12, D13 and D14 in `DECISIONS.md`.

Next actions already added from contact pages cannot be re-linked automatically: nothing recorded which contact they came from.

## Order

16.0 and 16.1 first, then 16.2 to 16.4 (speed), then 16.5 to 16.9 (bugs and usability), then 16.10 and 16.11 (cleanup), then 16.R.

## Left alone on purpose

- **Large files** such as `app-shell.tsx` and `communication-fields.tsx`: long, but each does one job.
- **Repeated metric calculations on the dashboard:** measured at under 60 ms at five times the demo data.
- **Caching records across users:** row security makes it risky, and it should not be needed after 16.2.
- **Contact pages that load in several steps:** re-measure after 16.0 before restructuring.
