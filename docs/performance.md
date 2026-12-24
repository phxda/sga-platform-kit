# Performance (task 10.4)

Budgets at 5x demo data: dashboard under 1 s, search under 300 ms, filtered lists under 500 ms.

## How it was measured

- A scratch database (`perf_scratch`) in the local Postgres container, restored from the main
  local database, then scaled by cloning every initiative, communication, contact, department,
  task, decision and their child rows four times (`name xN` copies). Counts at 5x:
  200 initiatives, 600 communications, 300 contacts, 150 departments, 120 tasks, 400 progress
  updates, about 1,200 audit rows. The main database was never reset, reseeded or scaled, and the
  scratch database was dropped afterwards.
- SQL: every database function the pages call, run as the President (sees everything) and as a
  Senator (row security narrows), five runs each, best and worst of five. Run under
  `set role authenticated` with the user's JWT claims, so row security is evaluated as in the app.
- HTTP: a second PostgREST container pointed at the scratch database, called with a signed
  user token for the exact RPC and embed strings the pages use (so row security, JSON encoding
  and PostgREST overhead are included). The page render in Next.js was not measured on the
  scratch data, because the app talks to the one local Supabase stack.

## Results (best of five, President)

| Call                                                                   | 1x SQL | 5x SQL       | 5x over HTTP | Budget       |
| ---------------------------------------------------------------------- | ------ | ------------ | ------------ | ------------ |
| `metrics()` (all dashboard numbers)                                    | 16 ms  | 46 ms        | 49 ms        |              |
| `dashboard_cards()`                                                    | 16 ms  | 56 ms        | 57 ms        |              |
| `dashboard_cards` with a committee filter                              | 35 ms  | 108 ms       |              |              |
| Dashboard total (cards + lists + needs attention, sequential estimate) |        | about 250 ms |              | under 1 s    |
| `search('housing')`                                                    | 4 ms   | 8 ms         | 11 ms        | under 300 ms |
| `search('stud')` (prefix)                                              | 3 ms   | 7 ms         | 10 ms        | under 300 ms |
| Initiative list, no filter (500 cap)                                   | 1 ms   | 6 ms         | 10 ms        | under 500 ms |
| Initiative list, committee filter                                      | 1 ms   | 2 ms         | 8 ms         | under 500 ms |
| Communication list (500 cap, with embeds)                              | 4 ms   | 16 ms        | 27 ms        | under 500 ms |
| Communication list, text search                                        | 1 ms   | 2 ms         | 4 ms         | under 500 ms |
| Contacts directory (500)                                               |        |              | 5 ms         | under 500 ms |
| Task list                                                              | 1 ms   | 3 ms         | 3 ms         | under 500 ms |
| `committee_report_metrics`                                             | 16 ms  | 42 ms        |              |              |
| `senator_report_metrics`                                               | 7 ms   | 26 ms        |              |              |

The Senator figures are within 10% of the President's. The dashboard estimate adds the dashboard's
queries one after another; the page runs most of them in parallel.

## Findings

- Nothing is near a budget. The slowest call, `dashboard_cards` with a filter, takes about
  110 ms; metric work grows roughly linearly (about 3x for 5x the rows).
- Tables at 5x are a few pages each, so the planner reads them sequentially and no index changes
  a time at this size. The existing index set already covers every list ordering, filter, search
  (full text and trigram) and the partial indexes the metrics use.
- Row-security checks read `positions` and `member_positions` many times, but the policies use
  `(select ...)` so each check runs once per statement, not once per row.
- Lists were already bounded: initiative and communication lists load at most 500 rows and show
  the true total, directory lists at most 500, notifications 20, calendar and task views 1000.
  No list needed new pagination.

## Changes

Migration `20261101000035_performance_indexes.sql` adds indexes for columns that filter or look
up rows but had none (initiative outcome, response contact, update status, position committee,
assignment term, contact title and email trigram). Timings before and after on the 5x data are
unchanged within noise, as expected; they keep these paths flat as the data grows past 5x.

## Shared JavaScript (task 16.10)

What every signed-in page downloads (framework, layouts and the shell), gzipped, from a production
build of the commit before the task and the task itself:

| Page     | Shared before | Shared after | Whole page before | Whole page after |
| -------- | ------------- | ------------ | ----------------- | ---------------- |
| Home     | 348.6 KB      | 235.9 KB     | 360.8 KB          | 261.2 KB         |
| My Work  | 348.6 KB      | 235.9 KB     | 360.6 KB          | 261.1 KB         |
| Contacts | 348.6 KB      | 235.9 KB     | 370.5 KB          | 260.9 KB         |

68 KB of the saving is the Supabase browser client, now fetched when someone uploads a file. The
rest is the +New forms, fetched when the +New menu or one of its sheets is first opened.
Measured by summing the gzipped files that `.next/build-manifest.json` (`rootMainFiles`) and each
page's client reference manifest (`entryJSFiles` of its layouts, then of the page) list.

## Re-running

Restore the local database into a scratch one (`pg_dump | psql` into a new database), scale it
with copies of the rows, and time the functions above as an authenticated role. Never scale the
main local database: two e2e specs depend on the exact demo data.
