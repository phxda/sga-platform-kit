# Architecture brief

Starting point for task 1.1, which turns this into the authoritative `ARCHITECTURE.md` at the repo root. After 1.1 lands, `ARCHITECTURE.md` wins over this file.

## Stack

| Layer | Choice | Why |
|---|---|---|
| App | Next.js App Router, Server Components, Server Actions, TypeScript strict | One codebase for UI and server; fast on phones |
| Database | Supabase Postgres with Row-Level Security, `pg_trgm`, full-text search, `pg_cron` | Permissions enforced in the database, so search, reports and exports can't leak records |
| Auth, files | Supabase Auth (email magic link, invite only), Supabase Storage | No passwords; documents follow the same access rules |
| UI | Tailwind with custom tokens, Radix primitives, TanStack Table, dnd-kit, visx | Accessible behavior without a default look; charts that match the design system |
| Validation | Zod schemas shared by forms and Server Actions | One rule set on client and server |
| Email | Resend + React Email (dev: log to console / local Mailpit) | Notifications and invitations |
| PDF | `@react-pdf/renderer` | Report summaries, initiative handoff PDFs |
| Tests | Vitest, Playwright, pgTAP (`supabase test db`) | RLS tested at the database |
| Hosting | Vercel + Supabase, owned by the shared SGA account (D9) | Low cost, survives turnover |

All reads run under the signed-in user's Supabase session so RLS applies everywhere. The service-role key is used only by the daily reminder job and the invitation sender, never in request paths that return data to users.

```mermaid
flowchart LR
  UI["Browser"] --> RSC["Server Components (reads)"]
  UI --> SA["Server Actions (writes)"]
  UI --> API["Route handlers: CSV/PDF export, ICS feed, autofill"]
  RSC --> PG[("Postgres + RLS")]
  SA --> PG
  SA --> ST["Storage"]
  API --> PG
  CRON["pg_cron daily job"] --> PG
  PG -- notification rows --> MAIL["Resend email"]
  API -. optional .-> AI["Claude API (task 9.1)"]
```

## Committees

Exactly these seven, plus **Executive** as an extra affiliation for ownership and filtering, plus **Other** as an extra initiative category:

Academic Affairs · Student Services · Civic Engagement · Internal Affairs · Health, Safety, and Sustainability · Committee on Student Organizations · Finance

## Data model (starting shape)

Key choices:

- **Status and outcome are separate.** Each configurable status maps to a fixed **kind**: `proposed`, `planned`, `active`, `attention`, `paused`, `done`, `discontinued`. Metrics count by kind, so statuses can be renamed or added safely. Outcome is its own configurable list (Successful, Partially successful, Not successful, Useful outcome despite discontinuing).
- **Outcome rule in the database.** Moving an initiative into a `done` or `discontinued` kind requires outcome and outcome explanation (trigger or check), so kanban drag, quick update, abandon and API all obey it.
- **Owners can be members or committees.** `initiative_owner(initiative_id, member_id | committee_id, role: lead|supporter)`.
- **One task table** for initiative next actions and communication follow-ups: owner, due date, status, optional initiative or communication.
- **Positions are data** (D1): `position(name, group, tier, requires_committee, requires_class_year)`, `member_position(member_id, position_id, committee_id?, class_year?, term_id)`.
- **Readable IDs** from per-type sequences, never reused: `INI-0042`, `COM-0108`, `DEC-0007`, `CON-0031`, `DEP-0012`, `TSK-0250`.
- **Audit log** via triggers on initiatives and communications: field, old value, new value, actor, time. This is the initiative changelog.

```mermaid
erDiagram
  MEMBER ||--o{ MEMBER_POSITION : holds
  POSITION ||--o{ MEMBER_POSITION : "assigned as"
  MEMBER_POSITION }o--o| COMMITTEE : "for committee"
  MEMBER ||--o{ INVITATION : "invited as"
  INITIATIVE ||--o{ INITIATIVE_OWNER : "led or supported by"
  INITIATIVE_OWNER }o--o| MEMBER : "member owner"
  INITIATIVE_OWNER }o--o| COMMITTEE : "committee owner"
  INITIATIVE }o--|| STATUS : "current status"
  INITIATIVE }o--o| OUTCOME : "final outcome"
  INITIATIVE }o--|| CATEGORY : "committee or Other"
  INITIATIVE ||--o{ PROGRESS_UPDATE : receives
  INITIATIVE ||--o{ BLOCKER : has
  INITIATIVE ||--o{ UPDATE_REQUEST : "update requested"
  INITIATIVE ||--o{ TASK : "next actions"
  COMMUNICATION ||--o{ TASK : "follow-ups"
  MEMBER ||--o{ TASK : owns
  COMMUNICATION }o--|| MEMBER : "responsible member"
  COMMUNICATION ||--o{ COMM_PARTICIPANT : "members involved"
  COMMUNICATION }o--o| CONTACT : "non-SGA individual"
  COMMUNICATION }o--o| DEPARTMENT : affiliation
  COMMUNICATION ||--o{ COMMITMENT : "by either party"
  CONTACT }o--o| DEPARTMENT : "works in"
  DEPARTMENT ||--o{ RELATIONSHIP_OWNER : "owned by"
  RELATIONSHIP_OWNER }o--|| MEMBER : "e.g. Student Services Liaison"
  RECORD_LINK }o--o| INITIATIVE : links
  RECORD_LINK }o--o| COMMUNICATION : links
  RECORD_LINK }o--o| DECISION : links
  RECORD_LINK }o--o| DOCUMENT : links
  MEMBER ||--o{ NOTEBOOK_ENTRY : writes
  MEMBER ||--o{ NOTIFICATION : receives
  NOTIFICATION ||--o{ REMINDER_LOG : "sent as"
  AUDIT_LOG }o--|| MEMBER : actor
```

Configuration tables not drawn: `status` (label, kind, order), `outcome`, `category`, `comm_channel` (Email, Meeting, Call, Other), `comm_status` (Awaiting response, Responded, Follow-up needed, Closed), `custom_field_def` (entity, type, options, required, order; values stored in a JSONB column with a GIN index), `saved_report`, `setting` (reminder values from D6, branding logo path from D8, autofill enabled flag), `term` (legislative session; default reporting period and tenure).

## Initiative lifecycle

```mermaid
stateDiagram-v2
  state "Proposed" as P
  state "Planned" as PL
  state "In Progress" as IP
  state "Requires Attention" as RA
  state "On Hold" as OH
  state "Completed" as C
  state "Abandoned / Discontinued" as D
  [*] --> P
  P --> PL
  P --> IP
  PL --> IP
  IP --> RA
  RA --> IP
  IP --> OH
  OH --> IP
  IP --> C
  RA --> C
  P --> D
  PL --> D
  IP --> D
  RA --> D
  OH --> D
```

Entering Completed or Abandoned requires outcome and explanation. A Senator's "delete" is the transition to Abandoned (D7).

## Access matrix

Tiers come from positions (D1). Effective access is the union of a member's tiers.

| Capability | Viewer | Executive | Senator | Committee Lead | Leadership |
|---|---|---|---|---|---|
| Home, Initiatives, Communications, Committees, Contacts tabs | view | view | view | view | view |
| Create initiative | no | no | yes | yes | yes |
| Edit initiative | no | no | if lead or supporter | + own committee's | any |
| Abandon ("delete") initiative | no | no | own (originated) only | own only | any |
| Log communication, contact, decision, follow-up, document | no | yes | yes | yes | yes |
| Request an update from an owner | no | no | no | own committee | any |
| Calendar and Follow-Ups | own items | own items | own items | own items | everyone's |
| Own Senator report (in My Work) | no | no | yes | yes | yes |
| Committee report (in Committees tab) | no | no | no | own committee | any |
| Reports and Analytics tab | no | no | no | no | yes |
| Settings and Administration tab (members, positions, invitations, statuses, fields, reminders, branding) | no | no | no | no | yes |
| Personal notebook | owner only | owner only | owner only | owner only | owner only |
| Shared notebook | owner | owner | owner + Leadership | owner + Leadership | read all |

Student Services departmental liaisons are relationship owners on departments. Communications are visible to every tier, so liaisons see all logs for their departments, and their liaison role shows in the "Before you reach out" panel.

## Shared filter contract

Every list, dashboard card, chart and report accepts the same filters: date range (defaults to the current term), committee (including Executive), member, status, outcome, department, stakeholder (contact). Filters live in the URL.

## Metric definitions

| Metric | Definition |
|---|---|
| Total initiatives in period | Active at any point in the period: created on or before period end, and not closed before period start |
| In progress | Current status kind `active` or `attention` |
| Completed | Kind `done`, closed within the period |
| Roadblocks needing Exec attention | Open blockers flagged "needs Leadership attention", or kind `attention` |
| Overdue updates | Open initiatives whose last progress update is older than the D6 setting |
| Active communications | Communication status not Closed |
| Pending departmental responses | Communication status Awaiting response |
| Overdue follow-ups | Open tasks with due date before today |
| Average time to close | Closed date minus start date (creation date when no start date) |

Every card query also returns the matching record IDs, so clicking a card opens exactly those records.

## Reminder and escalation job

```mermaid
flowchart LR
  J["Daily job"] --> A{"Initiative: no update for N days?"}
  J --> B{"Task past due?"}
  A -- yes --> O["Mark overdue"]
  B -- yes --> O
  O --> R{"Owner already reminded for this overdue period?"}
  R -- no --> N["Remind owner once: in-app + email"]
  R -- yes --> C{"Still overdue after escalation delay?"}
  N --> C
  C -- yes, not yet escalated --> E["Notify Exec VP and POTS; add to Needs attention"]
```

Values from Settings > Reminders (D6). Each reminder and escalation is a `reminder_log` row, so nothing is sent twice and history is reportable.
