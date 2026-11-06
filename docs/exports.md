# Exports and the end-of-term package

Every file is built by a route under `/api/export/`, under the signed-in member's own
session, so row security decides what is in it. Signed-out requests are sent to the sign-in
page by the proxy.

| Where                                                                                 | Button                      | Route                                                                                                      |
| ------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Initiatives, Communications, Contacts and Departments, Decisions                      | Export CSV                  | `/api/export/csv/<initiatives\|communications\|contacts\|departments\|decisions>?<the page's query>`       |
| Finance (members with finance access only)                                            | Export CSV                  | `/api/export/csv/finance?<the page's query>` (403 without finance access; every page of the filtered list) |
| My Work follow-ups                                                                    | (same route)                | `/api/export/csv/tasks`                                                                                    |
| Reports (Organization, Senator, Committee), My Work's Senator report, a custom report | Export CSV, Download PDF    | `/api/export/csv/report`, `/api/export/pdf/report` with `report=organization\|senator\|committee\|custom`  |
| An initiative                                                                         | Download PDF                | `/api/export/pdf/initiative/<INI-ref>`                                                                     |
| Settings, Leadership only                                                             | Download end-of-term export | `/api/export/term`                                                                                         |

## Rules

- **Rows.** A list's CSV takes the page's own URL parameters and calls the page's query, so it
  holds the rows the filters show (lists show at most 500).
- **Dates.** List and term CSVs use ISO dates (`2026-10-30`; timestamps in UTC) so they sort and
  parse. Reports (CSV and PDF) use American dates (`Oct 30, 2026`).
- **Spreadsheets.** UTF-8 with a byte order mark, CRLF rows, quotes doubled. A text cell that
  starts with `=`, `+`, `-`, `@`, tab or CR gets a leading apostrophe so Excel and Sheets never run it.
  `scripts/import-term-export.mjs` removes that apostrophe on import.
- **Logo.** PDFs print the logo from Settings > Branding (PNG or JPEG), else the "SGA LOGO" placeholder.
- **Personal notes** are never exported, by anyone, and the code under `src/server/exports/` and
  `src/app/api/` may not name them (`src/server/notebook-privacy.test.ts`).

## Finance

Finance requests are visible only to Leadership and to members holding a position in the Finance
committee (`finance_access`). The Finance CSV answers 403 to everyone else and holds no rows for
them; amounts are in dollars, dates ISO. Finance never appears in the other CSVs, the reports or
global search for a member without access. The end-of-term ZIP is Leadership-only, and Leadership
has finance access, so it carries `finance_statuses`, `finance_requests` and `finance_actions`
(without the generated search column), the attached finance documents, and the `finance_stall_days`
setting. The importer moves `finance_request_ref_seq` past the highest `FIN-` ref.

## End-of-term ZIP

Leadership only (`public.term_export_gate()` raises `42501`; the route answers 403).
`data/<table>.csv` for each allow-listed table (see `TERM_TABLES` in `src/server/exports/term.ts`),
`data/custom_field_values.csv` (readable, one row per record and field), `documents/<document id>/<file>`
for every attached file, and `manifest.json` (schema version, export date, every file with its row
count, every document, totals). Members are exported without their sign-in link.

## Restoring

```
node scripts/import-term-export.mjs export.zip --db <blank database> [--replace]
```

Loads the CSVs in manifest order (parents first) as the `postgres` user with
`session_replication_role = replica`, keeping ids, refs and timestamps; moves the ref sequences past
the highest ref; returns members as "invited" (they need a new invitation). Documents' files stay
in the ZIP for a person to upload again. The integration test
(`src/server/exports/term-export.integration.test.ts`) does this into a scratch database it creates and drops.
