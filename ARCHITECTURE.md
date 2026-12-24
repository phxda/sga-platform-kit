# Architecture

The authoritative design for the SGA platform, written in task 1.1 from `plan/ARCHITECTURE-BRIEF.md`, `plan/DECISIONS.md` and `plan/SPEC.md`. It supersedes the brief. Where anything here conflicts with `DECISIONS.md`, the decisions win; tell the orchestrator rather than silently diverging.

- Exact DDL for the first schema: `supabase/schema-design.sql` (task 1.2 turns it into migrations). After 1.2, `supabase/migrations/` is what actually runs; later schema changes are new migrations, and this file is updated in the same commit.
- Decisions are cited inline as **D1** to **D11**; section 16 lists where each one lands.

## Contents

1. System overview
2. Folder structure
3. Data model (conventions, diagram, every table, views, triggers, spec field mapping)
4. Accounts, invitations and sign-in
5. Permissions (final access matrix, row rules, helpers, RLS, storage, negative cases)
6. Application patterns (clients, Zod, Server Actions, RPCs, queries, errors, end-to-end timing tests)
7. Shared filter contract
8. Metric definitions
9. Reminders, escalation, notifications and email
10. Search
11. Documents and storage
12. Calendar feed
13. Exports and the transition package
14. Screenshot and PDF autofill
15. The five guiding questions as SQL
16. Decisions D1 to D14

---

## 1. System overview

| Layer      | Choice                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------- |
| App        | Next.js App Router (Server Components for reads, Server Actions for writes), TypeScript strict  |
| Database   | Supabase Postgres 17 with Row-Level Security, `pg_trgm`, full-text search, `pg_cron` + `pg_net` |
| Auth       | Supabase Auth, email magic link, invite only (D5)                                               |
| Files      | Supabase Storage, policies that mirror the record a file is attached to                         |
| UI         | Tailwind with tokens from `src/styles/tokens.css`, Radix, TanStack Table, dnd-kit, visx         |
| Validation | Zod 4 schemas in `src/lib/schemas`, shared by forms and Server Actions                          |
| Email      | Resend + React Email; console output when `RESEND_API_KEY` is unset in local dev                |
| PDF        | `@react-pdf/renderer`                                                                           |
| Tests      | Vitest, Playwright, pgTAP (`supabase test db`)                                                  |
| Hosting    | Vercel + Supabase under the shared SGA account (D9)                                             |

```mermaid
flowchart LR
  B["Browser"] --> RSC["Server Components: reads"]
  B --> SA["Server Actions: writes"]
  B --> RH["Route handlers: exports, ICS feed, autofill, jobs"]
  RSC -->|user session| PG[("Postgres + RLS")]
  SA -->|user session| PG
  SA -->|user session| ST["Storage"]
  RH -->|user session or anon definer function| PG
  CRON["pg_cron + pg_net"] -->|CRON_SECRET| JOB["/api/jobs/*"]
  JOB -->|service role| PG
  JOB --> MAIL["Resend"]
  INV["Invitation send and redeem"] -->|service role: Auth admin only| AUTH["Supabase Auth"]
  RH -. "task 9.1" .-> AI["Claude API"]
```

Principles:

- **Permissions live in the database.** Every read runs under the signed-in user's session, so RLS bounds every list, search, report and export. The app mirrors capabilities only to hide UI it would refuse anyway.
- **The service-role key** is imported only by `src/server/jobs/**` (the scheduled job: reminders, escalation and notification email delivery) and `src/server/invitations/**` (sending and redeeming invitations, which needs the Auth admin API). It never serves data back to a user. The first task that creates `src/lib/supabase/admin.ts` (1.4) adds an ESLint `no-restricted-imports` rule enforcing this.
- **Capture once, reuse everywhere.** Dashboards, reports, timelines and exports are queries over the same records; nothing is a hand-maintained summary.
- **Nothing is hard-deleted from the UI** (D7). Records are archived, closed, cancelled or ended. Only link rows, owners, participants, notebook entries, saved reports and unused list entries can be deleted.
- `APP_ENV` is `local`, `preview` or `production` (`src/lib/env.ts`). Dev-only routes check it at request time.

## 2. Folder structure

```text
src/
  app/
    (auth)/sign-in, auth/callback, invite/[token], welcome     sign-in and first-run (1.4)
    (app)/layout.tsx                                            app shell (2.3)
    (app)/page.tsx                                              Home Dashboard (6.2)
    (app)/initiatives, initiatives/[ref]                        INI- pages (3.6-3.8)
    (app)/communications, communications/[ref]                  COM- pages (3.9)
    (app)/committees, committees/[slug]                         (3.2, 6.4)
    (app)/contacts, contacts/[ref], departments/[ref]           directory (3.3)
    (app)/decisions/[ref]                                       DEC- pages (3.10)
    (app)/members/[id]                                          member profiles (3.2)
    (app)/my-work                                               personal workspace (6.3)
    (app)/calendar                                              Calendar and Follow-Ups (5.4)
    (app)/reports, reports/builder, reports/builder/[id]        Leadership only (7.x)
    (app)/settings/...                                          Leadership only (8.1)
    api/jobs/reminders, api/jobs/email                          CRON_SECRET routes (5.1, 5.2)
    api/calendar/[token]                                        ICS feed (5.4)
    api/export/...                                              CSV, PDF, ZIP (7.3)
    dev/components, dev/sign-in                                 APP_ENV=local only (2.2, 1.4)
    prototypes/                                                 static prototypes (2.1)
  components/ui/                                                design-system components (2.2)
  components/custom-fields/                                     custom field inputs, values, columns, filters (3.1)
  components/<feature>/                                         feature components
  lib/
    env.ts                       APP_ENV and email transport checks
    permissions.ts               tiers, capabilities, TIER_CAPABILITIES (1.3)
    status-kinds.ts              the seven status kinds (exists)
    refs.ts                      INI-/COM-/DEC-/CON-/DEP-/TSK- parsing and formatting
    filters.ts                   shared filter contract: URL <-> object (section 7)
    custom-fields/               custom field engine (3.1): types, engine (format, sort, descriptors), filters
    config-lists.ts              registry of the editable lists (3.1)
    dates.ts                     app time zone helpers (America/New_York)
    db-errors.ts                 SQLSTATE -> ActionError mapping (section 6.6)
    action-result.ts             ActionResult type
    database.types.ts            generated by pnpm db:types
    supabase/server.ts           session client for RSC, actions, route handlers
    supabase/browser.ts          browser client (rare)
    supabase/admin.ts            service role; jobs and invitations only
    schemas/<entity>.ts          Zod schemas (section 6.2)
  server/
    actions/<feature>.ts         Server Actions ("use server")
    queries/<feature>.ts         reads ("server-only")
    jobs/                        reminders + email delivery (service role)
    invitations/                 send and redeem (service role, Auth admin)
    email/                       React Email templates and the transport
    exports/                     CSV, PDF, term ZIP builders
  proxy.ts                       Next.js 16 request proxy (middleware): session refresh, signed-out redirect
  styles/                        tokens.css, contrast checks (exists)
supabase/
  schema-design.sql              this design as SQL (task 1.1)
  migrations/                    ordered migrations (1.2 onward)
  tests/                         pgTAP, one file per area (01-refs, 02-audit, 10-rls-initiatives, ...)
  seed/seed.sql, seed/demo.sql   production seed (1.5), demo seed (1.5, local only; all dates relative to the run day, checked by `pnpm test:seed`)
e2e/                             Playwright
docs/                            guides (10.5), launch (10.6)
```

---

## 3. Data model

### 3.1 Conventions

- **Names.** Tables are plural `snake_case`; foreign keys are `<thing>_id`; instants are `*_at timestamptz`; calendar dates are `*_date` or `*_on` (`date`).
- **Keys.** Every table has a `uuid` primary key (`gen_random_uuid()`), except join tables keyed by their pair, the `settings` singleton, `calendar_feeds` (keyed by member) and `audit_log` (bigint identity).
- **Readable IDs.** Seven record types carry a `ref`: `INI-` initiatives, `COM-` communications, `DEC-` decisions, `CON-` contacts, `DEP-` departments, `TSK-` tasks, `FIN-` finance requests (task 11.1). A `before insert or update of ref` trigger (`private.assign_ref`) takes the next value of the type's sequence and formats it with `private.format_ref`: at least four digits, never truncated (`INI-0042`, `INI-12345`). Client-supplied refs are ignored; changing a ref raises `SG007`. Sequences are never reset, so refs are never reused. Pages are addressed by ref (`/initiatives/INI-0042`).
- **Actor columns** (`created_by`, `author_id`, `raised_by`, `requested_by`, `uploaded_by`, `assigned_by`, `added_by`, `invited_by`, notebook `owner_id`, ...) default to `private.current_member_id()` and are left out of the client column grants, so authorship can't be spoofed. They are nullable: seeds, imports and the job run with no member.
- **System-maintained columns** (`ref`, `created_at`, `updated_at`, `updated_by`, `status_changed_at`, `closed_at`, `closed_by`, `last_update_at`, `resolved_by`, `search_vector`, `display_name`) are written only by triggers and generated expressions. Clients have no grant on them. Seeds and imports, which run as `postgres`, may supply backdated values on insert.
- **Column-level grants.** RLS decides which rows a member may touch; grants decide which operations and columns. `authenticated` has `SELECT` on every table and only the explicit `INSERT`/`UPDATE (columns)`/`DELETE` grants in section 16 of `schema-design.sql`. A new table gets `SELECT` only by default (default privileges are set that way), and **a migration that adds a writable column must grant it** or clients can't write it. `anon` has no table access at all.
- **Fixed sets are enums, editable lists are tables.** Enums: tiers, status kinds, owner roles, task status, channel kinds, communication status kinds and the others in section 1 of `schema-design.sql`. Tables (admin-editable, task 3.1/8.1): `initiative_statuses`, `outcomes`, `categories`, `communication_channels`, `communication_statuses`, `finance_statuses` (task 11.1), `custom_field_defs`, `positions`, `committees`, `terms`. Each list entry maps to a fixed **kind** where metrics need one, so renaming or adding entries never breaks counts.
- **Custom fields.** Definitions in `custom_field_defs`; values in a `custom_fields jsonb` column on `initiatives`, `communications`, `contacts` and `departments`, keyed by the definition's immutable `key`, with a GIN (`jsonb_path_ops`) index. Value shapes: short/long text and url `string`; number `number`; date `"YYYY-MM-DD"`; single select `string` (an option value); multi-select `string[]`; member `uuid` string; checkbox `boolean`. Task 3.1 adds a trigger validating values against definitions (`SG004`); "required" is enforced by forms only, so adding a required field later never invalidates old rows.
- **Archive, close, end; don't delete.** `is_archived` on directory and list rows; `closed_at` on initiatives, communications and tasks; `ended_at`/`left_at` on positions, memberships and relationship owners.
- **Time zone.** SGA's dates are in `settings.time_zone` (default `America/New_York`). SQL uses `private.local_date(ts)` and `private.app_today(now)`; TypeScript uses `src/lib/dates.ts`. "Overdue", "today", periods and "closed in period" all use local dates.
- **Search columns.** `search_vector tsvector` generated columns (names with the `simple` configuration, prose with `english`) plus trigram GIN indexes on names and titles (`extensions.gin_trgm_ops`). Task 4.2 builds the search function on them.

**Domain error codes** (custom SQLSTATEs; `src/lib/db-errors.ts` maps them, section 6.6):

| Code    | Key                        | Raised when                                                                                                |
| ------- | -------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `SG001` | `outcome_required`         | An initiative enters a `done` or `discontinued` kind without outcome and explanation                       |
| `SG002` | `closure_required`         | A communication enters the `closed` kind without outcome and closure notes                                 |
| `SG003` | `status_kind_in_use`       | A status in use would move between open and closed kinds                                                   |
| `SG004` | `invalid_custom_field`     | A custom field value doesn't match its definition (task 3.1)                                               |
| `SG005` | `position_scope`           | A position assignment lacks, or wrongly has, a committee or class year                                     |
| `SG006` | `invalid_link`             | A record link points at itself or at a missing record                                                      |
| `SG007` | `immutable`                | A ref, or a custom field's key, entity or type, would change                                               |
| `SG008` | `abandon_not_allowed`      | Entering or leaving a `discontinued` kind without abandon rights (task 1.3)                                |
| `SG009` | `forbidden_change`         | A guarded change the caller may not make, e.g. changing an originator (task 1.3)                           |
| `SG010` | `finance_outcome_required` | A finance request enters a closed kind (`paid`, `denied`, `withdrawn`) without an outcome note (task 11.1) |

### 3.2 Entity diagram

```mermaid
erDiagram
  MEMBERS ||--o{ MEMBER_POSITIONS : holds
  POSITIONS ||--o{ MEMBER_POSITIONS : "assigned as"
  COMMITTEES |o--o{ MEMBER_POSITIONS : "committee of a chair"
  MEMBERS ||--o{ COMMITTEE_MEMBERSHIPS : "sits on"
  COMMITTEES ||--o{ COMMITTEE_MEMBERSHIPS : roster
  MEMBERS ||--o{ INVITATIONS : "invited as"
  COMMITTEES |o--o| CATEGORIES : "category of"
  INITIATIVES ||--o{ INITIATIVE_OWNERS : "lead or supporter"
  MEMBERS |o--o{ INITIATIVE_OWNERS : "member owner"
  COMMITTEES |o--o{ INITIATIVE_OWNERS : "committee owner"
  INITIATIVE_STATUSES ||--o{ INITIATIVES : "current status"
  OUTCOMES |o--o{ INITIATIVES : "final outcome"
  CATEGORIES ||--o{ INITIATIVES : "category or area"
  INITIATIVES ||--o{ PROGRESS_UPDATES : receives
  INITIATIVES ||--o{ BLOCKERS : has
  INITIATIVES ||--o{ UPDATE_REQUESTS : "update requested"
  INITIATIVES |o--o{ TASKS : "next actions"
  COMMUNICATIONS |o--o{ TASKS : "follow-ups"
  MEMBERS ||--o{ TASKS : owns
  MEMBERS ||--o{ COMMUNICATIONS : responsible
  COMMUNICATIONS ||--o{ COMMUNICATION_PARTICIPANTS : involves
  CONTACTS ||--o{ COMMUNICATIONS : "non-SGA individual"
  DEPARTMENTS |o--o{ COMMUNICATIONS : affiliation
  COMMUNICATIONS ||--o{ COMMUNICATION_RESPONSES : "responses received"
  COMMUNICATIONS ||--o{ COMMUNICATION_COMMITMENTS : "commitments"
  DEPARTMENTS |o--o{ CONTACTS : "works in"
  MEMBERS ||--o{ RELATIONSHIP_OWNERS : "owns relationship"
  DEPARTMENTS |o--o{ RELATIONSHIP_OWNERS : "owned"
  CONTACTS |o--o{ RELATIONSHIP_OWNERS : "owned"
  RECORD_LINKS }o--o{ LINKABLE_RECORD : "links any two"
  MEMBERS ||--o{ NOTEBOOK_ENTRIES : writes
  MEMBERS ||--o{ NOTIFICATIONS : receives
  NOTIFICATIONS |o--o{ REMINDER_LOG : "sent as"
  MEMBERS |o--o{ AUDIT_LOG : actor
  FINANCE_STATUSES ||--o{ FINANCE_REQUESTS : "current status"
  MEMBERS |o--o{ FINANCE_REQUESTS : "SGA point of contact"
  FINANCE_REQUESTS ||--o{ FINANCE_ACTIONS : "actions log"
  FINANCE_STATUSES |o--o{ FINANCE_ACTIONS : "status set"
```

`LINKABLE_RECORD` is any initiative, communication, decision, document, contact, department or finance request (the `record_type` enum; `finance_request` added in task 11.1).

### 3.3 Tables

Types are Postgres types. "Rules" lists nullability, defaults, checks and references. `→ t` means `references public.t (id)`; foreign keys use the default `no action` (a delete is refused while rows refer to it) unless the cell says `on delete cascade` or `set null`. Columns marked unique are backed by their unique index; every other index is listed under its table. Every table also has RLS enabled (section 5) and the grants in `schema-design.sql` section 16.

#### People, committees and access

**`committees`**: the seven standing committees (Academic Affairs; Student Services; Civic Engagement; Internal Affairs; Health, Safety, and Sustainability; Committee on Student Organizations; Finance) plus one `executive` row, **Executive**, an affiliation for ownership and filtering.

| Column                     | Type             | Rules                                                   |
| -------------------------- | ---------------- | ------------------------------------------------------- |
| `id`                       | uuid             | PK                                                      |
| `name`                     | text             | not null, unique, 1-120 chars                           |
| `slug`                     | text             | not null, unique, `^[a-z0-9]+(-[a-z0-9]+)*$` (URLs)     |
| `kind`                     | `committee_kind` | not null, default `standing`; `standing` or `executive` |
| `description`              | text             |                                                         |
| `sort_order`               | integer          | not null, default 0                                     |
| `is_archived`              | boolean          | not null, default false                                 |
| `search_vector`            | tsvector         | generated from `name`                                   |
| `created_at`, `updated_at` | timestamptz      | not null, default now()                                 |

Indexes: unique `(kind) where kind = 'executive'` (one Executive row); trigram on `name`.

**`terms`**: legislative sessions; the term containing today is the default reporting period.

| Column                     | Type        | Rules                                                                                                                     |
| -------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------- |
| `id`                       | uuid        | PK                                                                                                                        |
| `name`                     | text        | not null, unique, 1-60 chars (e.g. "Fall 2026"; the demo seed names its two terms from dates relative to the day it runs) |
| `starts_on`, `ends_on`     | date        | not null; check `ends_on > starts_on`                                                                                     |
| `created_at`, `updated_at` | timestamptz | not null, default now()                                                                                                   |

Constraint: `exclude using gist (daterange(starts_on, ends_on, '[]') with &&)` (terms never overlap).

**`members`**: everyone ever invited. Never deleted, so authorship survives turnover. `user_id` links the Auth account once an invitation is accepted (D5).

| Column                 | Type            | Rules                                                                  |
| ---------------------- | --------------- | ---------------------------------------------------------------------- |
| `id`                   | uuid            | PK                                                                     |
| `user_id`              | uuid            | unique, → `auth.users` on delete set null                              |
| `email`                | text            | not null, unique, stored lowercased and trimmed (check)                |
| `full_name`            | text            | 1-120 chars; confirmed at first sign-in                                |
| `preferred_name`       | text            | 1-120 chars; the name shown in the app when set                        |
| `display_name`         | text            | generated: preferred name, else full name, else the email's local part |
| `status`               | `member_status` | not null, default `invited`; `invited`, `active`, `deactivated`        |
| `profile_confirmed_at` | timestamptz     | set when the member confirms their name                                |
| `activated_at`         | timestamptz     |                                                                        |
| `deactivated_at`       | timestamptz     |                                                                        |
| `deactivated_by`       | uuid            | → `members`                                                            |
| `search_vector`        | tsvector        | generated from names and email                                         |
| `created_at`           | timestamptz     | not null, default now()                                                |
| `created_by`           | uuid            | → `members`, default current member                                    |
| `updated_at`           | timestamptz     | not null, default now()                                                |

Checks: `status <> 'active' or user_id is not null`; `status <> 'deactivated' or deactivated_at is not null`. Indexes: `status`; trigram on `display_name`; GIN on `search_vector`.

**`positions`**: positions are data (D1). Admins add positions and change the tier a position grants.

| Column                     | Type             | Rules                                                                           |
| -------------------------- | ---------------- | ------------------------------------------------------------------------------- |
| `id`                       | uuid             | PK                                                                              |
| `name`                     | text             | not null, unique. "YYYY" in a name is replaced by the class year in labels      |
| `position_group`           | `position_group` | not null; `executive`, `senate_internal`, `senate_external`, `advisor`          |
| `tier`                     | `tier`           | not null; `viewer`, `executive`, `senator`, `committee_lead`, `leadership`      |
| `requires_committee`       | boolean          | not null, default false; the assignment names a committee (chairs, vice chairs) |
| `requires_class_year`      | boolean          | not null, default false; the assignment carries a class year (class senators)   |
| `committee_id`             | uuid             | → `committees`; fixed affiliation (Executive for Executive-group positions)     |
| `committee_role`           | `committee_role` | `chair` or `vice_chair`; marks chairs on committee pages                        |
| `description`              | text             |                                                                                 |
| `sort_order`               | integer          | not null, default 0                                                             |
| `is_archived`              | boolean          | not null, default false                                                         |
| `created_at`, `updated_at` | timestamptz      | not null, default now()                                                         |
| `updated_by`               | uuid             | → `members` (trigger)                                                           |

Checks: not both `requires_committee` and `committee_id`; `committee_role` only when `requires_committee`. Index: `tier`. Trigger `positions_lock_scope`: the two `requires_*` flags can't change once the position has assignments (`SG005`).

**`member_positions`**: a member holding a position. Current means `assigned_at <= now()` and (`ended_at` null or in the future). Effective access is the union over current positions (D1).

| Column         | Type        | Rules                                                          |
| -------------- | ----------- | -------------------------------------------------------------- |
| `id`           | uuid        | PK                                                             |
| `member_id`    | uuid        | not null, → `members`                                          |
| `position_id`  | uuid        | not null, → `positions`                                        |
| `committee_id` | uuid        | → `committees`; required iff the position `requires_committee` |
| `class_year`   | smallint    | 2000-2100; required iff the position `requires_class_year`     |
| `term_id`      | uuid        | → `terms`; the term the assignment was made for (reporting)    |
| `assigned_at`  | timestamptz | not null, default now()                                        |
| `ended_at`     | timestamptz | check `>= assigned_at`; removing a position sets it            |
| `assigned_by`  | uuid        | → `members`, default current member                            |
| `created_at`   | timestamptz | not null, default now()                                        |

Indexes: `member_id`; `position_id`; `committee_id` (partial); unique open assignment `(member_id, position_id, committee_id, class_year) where ended_at is null`. Trigger `member_positions_validate` enforces the committee/class-year rule (`SG005`). D1's "one Chair per committee" describes the seeded setup and is not a constraint, so handovers can overlap and co-chairs are possible.

**`committee_memberships`**: the committee roster for members without a chair or vice chair position (spec: "list of committee members in each committee").

| Column         | Type        | Rules                               |
| -------------- | ----------- | ----------------------------------- |
| `id`           | uuid        | PK                                  |
| `committee_id` | uuid        | not null, → `committees`            |
| `member_id`    | uuid        | not null, → `members`               |
| `joined_at`    | timestamptz | not null, default now()             |
| `left_at`      | timestamptz | check `>= joined_at`                |
| `added_by`     | uuid        | → `members`, default current member |
| `created_at`   | timestamptz | not null, default now()             |

Indexes: `member_id`; unique `(committee_id, member_id) where left_at is null`.

**`invitations`** (D5): the emailed link carries a random 32-byte token; only its SHA-256 hex digest is stored. Status is derived: accepted (`accepted_at`), revoked (`revoked_at`), expired (`expires_at < now()`), otherwise pending.

| Column         | Type        | Rules                                                                |
| -------------- | ----------- | -------------------------------------------------------------------- |
| `id`           | uuid        | PK                                                                   |
| `member_id`    | uuid        | not null, → `members` (the invited member row)                       |
| `email`        | text        | not null, lowercased (the address the link was sent to)              |
| `token_hash`   | text        | not null, unique                                                     |
| `expires_at`   | timestamptz | not null; now() + `settings.invitation_expiry_days` (default 14, D5) |
| `invited_by`   | uuid        | → `members`, default current member                                  |
| `last_sent_at` | timestamptz | not null, default now()                                              |
| `send_count`   | integer     | not null, default 1, ≥ 1; resend increments it                       |
| `accepted_at`  | timestamptz |                                                                      |
| `revoked_at`   | timestamptz |                                                                      |
| `revoked_by`   | uuid        | → `members`                                                          |
| `created_at`   | timestamptz | not null, default now()                                              |

Check: not both accepted and revoked. Indexes: `member_id`; `email`; unique `(member_id) where accepted_at is null and revoked_at is null` (one open invitation per member).

#### Configuration

**`settings`**: one row (`id = true`). Everything in Settings that isn't a list (D6, D8, D11). Changes apply on the next query; nothing is cached across requests.

| Column                   | Type        | Rules                                                                                                                          |
| ------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `id`                     | boolean     | PK, default true, check `id`                                                                                                   |
| `time_zone`              | text        | not null, default `America/New_York`                                                                                           |
| `overdue_update_days`    | integer     | not null, default 14, 1-365 (D6)                                                                                               |
| `escalation_delay_days`  | integer     | not null, default 3, 0-90; 0 = escalate with the reminder (D6)                                                                 |
| `due_soon_days`          | integer     | not null, default 1, 0-30; "follow-up due soon" window (architecture default)                                                  |
| `invitation_expiry_days` | integer     | not null, default 14, 1-90 (D5)                                                                                                |
| `logo_path`              | text        | path in the public `branding` bucket; null shows the "SGA LOGO" placeholder (D8)                                               |
| `autofill_enabled`       | boolean     | not null, default false (D11)                                                                                                  |
| `autofill_monthly_limit` | integer     | > 0; null = use `AUTOFILL_MONTHLY_LIMIT` (D11)                                                                                 |
| `minutes_enabled`        | boolean     | not null, default true (task 12.3); turns minutes off while autofill stays on. Minutes run only when both are on               |
| `max_upload_mb`          | integer     | not null, default 25, 1-50 (task 3.10; the bucket caps at 50 MB)                                                               |
| `finance_stall_days`     | integer     | not null, default 14, 1-365; days an open finance request may sit in one status before its SGA contact is reminded (task 11.4) |
| `updated_at`             | timestamptz | not null, default now()                                                                                                        |
| `updated_by`             | uuid        | → `members` (trigger)                                                                                                          |

**`escalation_recipient_positions`** (D6): holders of these positions receive escalations. Seeded with Vice President (Exec VP) and President of the Senate (POTS).

| Column        | Type        | Rules                               |
| ------------- | ----------- | ----------------------------------- |
| `position_id` | uuid        | PK, → `positions` on delete cascade |
| `added_at`    | timestamptz | not null, default now()             |
| `added_by`    | uuid        | → `members`, default current member |

**`initiative_statuses`**: configurable labels, each mapped to a fixed kind.

| Column                     | Type          | Rules                                                                                    |
| -------------------------- | ------------- | ---------------------------------------------------------------------------------------- |
| `id`                       | uuid          | PK                                                                                       |
| `label`                    | text          | not null, 1-60 chars, unique case-insensitively                                          |
| `kind`                     | `status_kind` | not null; `proposed`, `planned`, `active`, `attention`, `paused`, `done`, `discontinued` |
| `description`              | text          |                                                                                          |
| `sort_order`               | integer       | not null, default 0 (kanban column order)                                                |
| `is_default`               | boolean       | not null, default false; at most one; never a closed kind (check)                        |
| `is_archived`              | boolean       | not null, default false                                                                  |
| `created_at`, `updated_at` | timestamptz   | not null, default now()                                                                  |

Trigger `initiative_statuses_lock_kind` (`SG003`). Seed: Proposed (proposed, default), Planned (planned), In Progress (active), Requires Attention (attention), On Hold (paused), Completed (done), Abandoned / Discontinued (discontinued). Closed kinds are `done` and `discontinued`; every other kind is open.

**`outcomes`**: `id` uuid PK; `label` text not null, unique case-insensitively, 1-80; `description` text; `sort_order` integer not null default 0; `is_archived` boolean not null default false; `created_at`, `updated_at`. Seed: Successful; Partially successful; Not successful; Useful outcome despite discontinuing.

**`categories`**: category or area: one per standing committee plus Other. `id` uuid PK; `label` text not null, unique case-insensitively; `committee_id` uuid unique → `committees` (null for Other); `description`; `sort_order`; `is_archived`; `created_at`, `updated_at`. Policy area in reports = category.

**`communication_channels`**: `id`; `label` (unique case-insensitively, 1-60); `kind` `channel_kind` not null (`email`, `meeting`, `call`, `other`); `sort_order`; `is_default` (at most one); `is_archived`; `created_at`, `updated_at`. Seed: Email (default), Meeting, Call, Other. The calendar shows communications whose channel kind is `meeting`.

**`communication_statuses`**: `id`; `label` (unique case-insensitively); `kind` `comm_status_kind` not null (`awaiting_response`, `responded`, `follow_up`, `closed`); `sort_order`; `is_default` (at most one, never `closed`); `is_archived`; `created_at`, `updated_at`. Trigger `communication_statuses_lock_kind` (`SG003`). Seed: Awaiting response (default), Responded, Follow-up needed, Closed.

**`custom_field_defs`** (task 3.1):

| Column                     | Type                  | Rules                                                                                                                          |
| -------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `id`                       | uuid                  | PK                                                                                                                             |
| `entity`                   | `custom_field_entity` | not null; `initiative`, `communication`, `contact`, `department`                                                               |
| `key`                      | text                  | not null, `^[a-z][a-z0-9_]{0,39}$`, unique per entity, immutable                                                               |
| `label`                    | text                  | not null, 1-80 chars                                                                                                           |
| `field_type`               | `custom_field_type`   | not null; `short_text`, `long_text`, `number`, `date`, `single_select`, `multi_select`, `member`, `checkbox`, `url`; immutable |
| `options`                  | jsonb                 | not null, default `[]`, an array of `{value, label}`; only for select types                                                    |
| `required`                 | boolean               | not null, default false (forms enforce it)                                                                                     |
| `help_text`                | text                  |                                                                                                                                |
| `sort_order`               | integer               | not null, default 0                                                                                                            |
| `is_archived`              | boolean               | not null, default false                                                                                                        |
| `created_at`, `updated_at` | timestamptz           | not null, default now()                                                                                                        |
| `created_by`               | uuid                  | → `members`, default current member                                                                                            |

Trigger `custom_field_defs_lock_identity` (`SG007`).

**The engine (task 3.1).** Every surface goes through one set of functions, so a field added in Settings appears everywhere on the next request with no code change: `getCustomFieldDefs(entity)` reads definitions per request (`src/server/queries/custom-fields.ts`); `describeCustomField`, `formatCustomFieldValue` and `customFieldSortValue` (`src/lib/custom-fields/engine.ts`) say how a value reads, sorts and filters, and give the report builder (7.2) its whitelist entry (`cf.<key>`); `src/components/custom-fields/` renders forms (`CustomFieldInputs`), detail pages (`CustomFieldList`), table columns and column-picker choices (`customFieldColumns`, `customFieldColumnChoices`) and filters (`CustomFieldFilterControls`). Archived fields leave forms, columns and filters; detail pages still show their stored values. The editable lists (statuses, outcomes, categories, channels, communication statuses) share one registry (`src/lib/config-lists.ts`), one query (`getConfigList`) and one set of Server Actions (`src/server/actions/config-lists.ts`: create, update, archive, delete if unused, reorder, set default). `/dev/custom-fields` (local only) shows every initiative surface fed by live definitions.

#### Initiatives

**`initiatives`**:

| Column                  | Type        | Rules                                                                                 |
| ----------------------- | ----------- | ------------------------------------------------------------------------------------- |
| `id`                    | uuid        | PK                                                                                    |
| `ref`                   | text        | not null, unique; `INI-0042` (trigger)                                                |
| `title`                 | text        | not null, 1-200 chars                                                                 |
| `description`           | text        | not null, non-blank; description and intended objectives                              |
| `originating_member_id` | uuid        | not null, → `members`, default current member                                         |
| `category_id`           | uuid        | not null, → `categories`                                                              |
| `status_id`             | uuid        | not null, → `initiative_statuses`                                                     |
| `progress_summary`      | text        | current progress summary; the "Post update" composer replaces it                      |
| `start_date`            | date        |                                                                                       |
| `target_date`           | date        | not null; target completion date                                                      |
| `outcome_id`            | uuid        | → `outcomes`; required in closed kinds (trigger, `SG001`)                             |
| `outcome_explanation`   | text        | required in closed kinds; the abandon reason (D7)                                     |
| `lessons_learned`       | text        |                                                                                       |
| `handoff_notes`         | text        |                                                                                       |
| `notes`                 | text        |                                                                                       |
| `custom_fields`         | jsonb       | not null, default `{}`, object                                                        |
| `status_changed_at`     | timestamptz | not null; system (insert: `created_at`)                                               |
| `closed_at`             | timestamptz | system; set on entering a closed kind, cleared on reopening                           |
| `last_update_at`        | timestamptz | not null; system; latest progress update (insert: `created_at`). The D6 overdue clock |
| `search_vector`         | tsvector    | generated: ref, title (A), description (B), progress summary (C)                      |
| `created_at`            | timestamptz | not null, default now()                                                               |
| `created_by`            | uuid        | → `members`, default current member                                                   |
| `updated_at`            | timestamptz | not null, default now() (trigger)                                                     |
| `updated_by`            | uuid        | → `members` (trigger)                                                                 |

Indexes: `status_id`; `category_id`; `originating_member_id`; `target_date`; `created_at`; `closed_at` (partial, not null); `last_update_at` (partial, open); GIN `custom_fields jsonb_path_ops`; GIN `search_vector`; trigram `title`.

**`initiative_owners`**: leads and supporters; each row is a member or a committee (including Executive). Multiple leads are allowed (co-leads).

| Column          | Type         | Rules                                       |
| --------------- | ------------ | ------------------------------------------- |
| `id`            | uuid         | PK                                          |
| `initiative_id` | uuid         | not null, → `initiatives` on delete cascade |
| `role`          | `owner_role` | not null; `lead` or `supporter`             |
| `member_id`     | uuid         | → `members`                                 |
| `committee_id`  | uuid         | → `committees`                              |
| `created_at`    | timestamptz  | not null, default now()                     |
| `created_by`    | uuid         | → `members`, default current member         |

Checks: exactly one of `member_id`, `committee_id`; unique `(initiative_id, member_id)` and `(initiative_id, committee_id)`, so nobody is both lead and supporter. Indexes: partial on `member_id` and on `committee_id`. A lead is required at creation (Zod + the `create_initiative` RPC), not by a constraint, because "Initiatives without assigned owners" is a real state the dashboard must show.

**`progress_updates`**:

| Column          | Type        | Rules                                                                |
| --------------- | ----------- | -------------------------------------------------------------------- |
| `id`            | uuid        | PK                                                                   |
| `initiative_id` | uuid        | not null, → `initiatives` on delete cascade                          |
| `author_id`     | uuid        | → `members`, default current member                                  |
| `body`          | text        | not null, non-blank                                                  |
| `status_id`     | uuid        | → `initiative_statuses`; the status the update set, if it changed it |
| `created_at`    | timestamptz | not null, default now()                                              |
| `edited_at`     | timestamptz | set when the author edits the body                                   |

Indexes: `(initiative_id, created_at desc)`; `(author_id, created_at desc)`. Trigger `progress_updates_touch_initiative` moves `initiatives.last_update_at` forward.

**`blockers`**: blockers and support needed.

| Column                       | Type        | Rules                                       |
| ---------------------------- | ----------- | ------------------------------------------- |
| `id`                         | uuid        | PK                                          |
| `initiative_id`              | uuid        | not null, → `initiatives` on delete cascade |
| `description`                | text        | not null, non-blank                         |
| `support_needed`             | text        |                                             |
| `needs_leadership_attention` | boolean     | not null, default false                     |
| `raised_by`                  | uuid        | → `members`, default current member         |
| `raised_at`                  | timestamptz | not null, default now()                     |
| `resolved_at`                | timestamptz | open while null                             |
| `resolved_by`                | uuid        | → `members` (trigger)                       |
| `resolution_note`            | text        |                                             |
| `updated_at`                 | timestamptz | not null, default now()                     |

Indexes: `(initiative_id) where resolved_at is null`; `(initiative_id) where resolved_at is null and needs_leadership_attention`.

**`update_requests`** (task 5.3): `id` uuid PK; `initiative_id` not null → `initiatives` on delete cascade; `requested_by` → `members` default current member; `message` text; `created_at` not null default now(); `resolved_at` timestamptz; `resolved_by_update_id` → `progress_updates`. Indexes: pending `(initiative_id) where resolved_at is null`; unique `(initiative_id, requested_by) where resolved_at is null` (one pending request per requester). Resolved by the next progress update on the initiative (5.3 adds that to the progress-update trigger).

#### Directory

**`departments`**: departments, offices, student organizations and outside organizations.

| Column                                                 | Type              | Rules                                                                                                            |
| ------------------------------------------------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `id`                                                   | uuid              | PK                                                                                                               |
| `ref`                                                  | text              | not null, unique; `DEP-0012`                                                                                     |
| `name`                                                 | text              | not null, 1-160 chars, unique case-insensitively                                                                 |
| `kind`                                                 | `department_kind` | not null, default `department`; `department`, `office`, `student_organization`, `external_organization`, `other` |
| `parent_id`                                            | uuid              | → `departments`; not itself                                                                                      |
| `description`                                          | text              |                                                                                                                  |
| `website`                                              | text              | `http(s)://` only                                                                                                |
| `email`, `phone`, `location`                           | text              |                                                                                                                  |
| `subject_areas`                                        | text[]            | not null, default `{}`                                                                                           |
| `notes`                                                | text              |                                                                                                                  |
| `custom_fields`                                        | jsonb             | not null, default `{}`, object                                                                                   |
| `is_archived`                                          | boolean           | not null, default false                                                                                          |
| `search_vector`                                        | tsvector          | generated: ref and name (A), description (B), subject areas (C)                                                  |
| `created_at`, `created_by`, `updated_at`, `updated_by` |                   | as on initiatives                                                                                                |

Indexes: unique `lower(name)`; `parent_id` (partial); GIN `subject_areas`; GIN `search_vector`; trigram `name`.

**`contacts`**: non-SGA individuals.

| Column                                                 | Type     | Rules                                                     |
| ------------------------------------------------------ | -------- | --------------------------------------------------------- |
| `id`                                                   | uuid     | PK                                                        |
| `ref`                                                  | text     | not null, unique; `CON-0031`                              |
| `full_name`                                            | text     | not null, 1-160 chars                                     |
| `title`                                                | text     | job title                                                 |
| `department_id`                                        | uuid     | → `departments`                                           |
| `email`                                                | text     | contains `@`; unique case-insensitively when present      |
| `phone`, `office_location`, `other_contact_info`       | text     |                                                           |
| `subject_areas`                                        | text[]   | not null, default `{}`                                    |
| `notes`                                                | text     |                                                           |
| `custom_fields`                                        | jsonb    | not null, default `{}`, object                            |
| `is_archived`                                          | boolean  | not null, default false                                   |
| `search_vector`                                        | tsvector | generated: ref and name (A), title (B), subject areas (C) |
| `created_at`, `created_by`, `updated_at`, `updated_by` |          | as on initiatives                                         |

Indexes: `department_id`; unique `lower(email)` (partial); GIN `subject_areas`; GIN `search_vector`; trigram `full_name`.

**`relationship_owners`**: who owns an institutional relationship, e.g. a Student Services departmental liaison. On a department or a single contact; a contact also shows its department's owners.

| Column          | Type        | Rules                                                                                |
| --------------- | ----------- | ------------------------------------------------------------------------------------ |
| `id`            | uuid        | PK                                                                                   |
| `member_id`     | uuid        | not null, → `members`                                                                |
| `department_id` | uuid        | → `departments`                                                                      |
| `contact_id`    | uuid        | → `contacts`                                                                         |
| `role_label`    | text        | not null, default `Relationship owner`, 1-80 chars (e.g. "Student Services Liaison") |
| `assigned_at`   | timestamptz | not null, default now()                                                              |
| `ended_at`      | timestamptz | check `>= assigned_at`; current while null                                           |
| `assigned_by`   | uuid        | → `members`, default current member                                                  |
| `created_at`    | timestamptz | not null, default now()                                                              |

Check: exactly one of `department_id`, `contact_id`. Indexes: `member_id`; partial `department_id`; partial `contact_id`; unique open `(member_id, department_id, contact_id, lower(role_label)) where ended_at is null`.

#### Communications

**`communications`**:

| Column                                                 | Type        | Rules                                                                     |
| ------------------------------------------------------ | ----------- | ------------------------------------------------------------------------- |
| `id`                                                   | uuid        | PK                                                                        |
| `ref`                                                  | text        | not null, unique; `COM-0108`                                              |
| `occurred_at`                                          | timestamptz | not null, default now(); date and time                                    |
| `responsible_member_id`                                | uuid        | not null, → `members`, default current member                             |
| `contact_id`                                           | uuid        | not null, → `contacts`; the non-SGA individual                            |
| `department_id`                                        | uuid        | → `departments`; defaults to the contact's department on insert (trigger) |
| `channel_id`                                           | uuid        | not null, → `communication_channels`                                      |
| `subject`                                              | text        | not null, 1-200 chars; subject and purpose                                |
| `summary`                                              | text        | not null, non-blank; summary of the interaction                           |
| `status_id`                                            | uuid        | not null, → `communication_statuses`                                      |
| `questions_raised`                                     | text        | questions or requests raised                                              |
| `source_url`                                           | text        | `http(s)://`; link to the original email, notes or document               |
| `outcome`                                              | text        | required on entering the closed kind (trigger, `SG002`)                   |
| `closure_notes`                                        | text        | required on entering the closed kind                                      |
| `closed_at`                                            | timestamptz | system                                                                    |
| `custom_fields`                                        | jsonb       | not null, default `{}`, object                                            |
| `search_vector`                                        | tsvector    | generated: ref, subject (A), summary (B), questions (C)                   |
| `created_at`, `created_by`, `updated_at`, `updated_by` |             | as on initiatives                                                         |

Indexes: `occurred_at desc`; `(responsible_member_id, occurred_at desc)`; `(contact_id, occurred_at desc)`; `(department_id, occurred_at desc)`; `status_id`; `channel_id`; GIN `custom_fields`; GIN `search_vector`; trigram on `subject` and on `summary` (related-record suggestions, 3.13).

**`communication_participants`**: SGA members involved. PK `(communication_id, member_id)`; `communication_id` → `communications` on delete cascade; `member_id` → `members`; `added_at` not null default now(); `added_by` default current member. Index: `member_id`.

**`communication_responses`**: responses received: who, what, when.

| Column                     | Type        | Rules                                          |
| -------------------------- | ----------- | ---------------------------------------------- |
| `id`                       | uuid        | PK                                             |
| `communication_id`         | uuid        | not null, → `communications` on delete cascade |
| `received_at`              | timestamptz | not null, default now()                        |
| `responder_contact_id`     | uuid        | → `contacts`                                   |
| `responder_name`           | text        | when the responder isn't in the directory      |
| `summary`                  | text        | not null, non-blank; what was said             |
| `recorded_by`              | uuid        | → `members`, default current member            |
| `created_at`, `updated_at` | timestamptz | not null, default now()                        |

Index: `(communication_id, received_at desc)` (latest response).

**`communication_commitments`**: commitments by either party.

| Column                     | Type                | Rules                                                    |
| -------------------------- | ------------------- | -------------------------------------------------------- |
| `id`                       | uuid                | PK                                                       |
| `communication_id`         | uuid                | not null, → `communications` on delete cascade           |
| `party`                    | `commitment_party`  | not null; `sga` or `external`                            |
| `description`              | text                | not null, non-blank                                      |
| `due_date`                 | date                |                                                          |
| `status`                   | `commitment_status` | not null, default `open`; `open`, `fulfilled`, `dropped` |
| `resolved_at`              | timestamptz         | system; set when status leaves `open`                    |
| `resolved_by`              | uuid                | → `members` (trigger)                                    |
| `created_at`, `updated_at` | timestamptz         | not null, default now()                                  |
| `created_by`               | uuid                | → `members`, default current member                      |

Indexes: `communication_id`; `(communication_id) where status = 'open'`.

#### Tasks

**`tasks`**: one table for next actions on initiatives, contacts and departments (D12) and communication follow-ups (spec: "Every follow-up or task should have an owner, due date, status, and linked initiative or communication when applicable").

| Column                                                 | Type          | Rules                                                 |
| ------------------------------------------------------ | ------------- | ----------------------------------------------------- |
| `id`                                                   | uuid          | PK                                                    |
| `ref`                                                  | text          | not null, unique; `TSK-0250`                          |
| `title`                                                | text          | not null, 1-200 chars; the next action                |
| `details`                                              | text          |                                                       |
| `owner_id`                                             | uuid          | not null, → `members`; person responsible             |
| `due_date`                                             | date          | not null; deadline                                    |
| `status`                                               | `task_status` | not null, default `open`; `open`, `done`, `cancelled` |
| `initiative_id`                                        | uuid          | → `initiatives`                                       |
| `communication_id`                                     | uuid          | → `communications`                                    |
| `contact_id`                                           | uuid          | → `contacts` (D12)                                    |
| `department_id`                                        | uuid          | → `departments` (D12)                                 |
| `closed_at`                                            | timestamptz   | system; when the task left `open`                     |
| `closed_by`                                            | uuid          | → `members` (trigger)                                 |
| `created_at`, `created_by`, `updated_at`, `updated_by` |               | as on initiatives                                     |

Check: `(status = 'open') = (closed_at is null)`. Indexes: `(owner_id, due_date) where status = 'open'`; `(owner_id, status)`; `(due_date) where status = 'open'`; partial `initiative_id`; partial `communication_id`; partial `contact_id`; partial `department_id`; partial `closed_at`. A task is **overdue** when `status = 'open'` and `due_date < app_today()` (D6: the day after its due date). Several links may be set (a follow-up from a communication about an initiative).

#### Decisions, documents and links

**`decisions`**: `id` uuid PK; `ref` (`DEC-0007`) not null unique; `title` not null 1-200; `decided_on` date not null default current_date; `decided_by` text not null 1-200 (a person, the Senate, the Executive Board: "Senate vote, 18-3"); `description` text; `search_vector` generated; `created_at`, `created_by`, `updated_at`, `updated_by`. Indexes: `decided_on desc`; GIN `search_vector`; trigram `title`. Linked records go through `record_links`.

**`documents`**: an uploaded file or a pasted link, attached to records through `record_links`.

| Column                     | Type            | Rules                                                          |
| -------------------------- | --------------- | -------------------------------------------------------------- |
| `id`                       | uuid            | PK (generated by the server before upload; the storage folder) |
| `title`                    | text            | not null, 1-200 chars                                          |
| `kind`                     | `document_kind` | not null; `file` or `link`                                     |
| `storage_path`             | text            | unique; `<id>/<file name>` in the `documents` bucket (check)   |
| `url`                      | text            | `http(s)://`                                                   |
| `mime_type`                | text            |                                                                |
| `size_bytes`               | bigint          | ≥ 0                                                            |
| `uploaded_by`              | uuid            | → `members`, default current member                            |
| `is_archived`              | boolean         | not null, default false                                        |
| `search_vector`            | tsvector        | generated from `title`                                         |
| `created_at`, `updated_at` | timestamptz     | not null, default now()                                        |

Check: a file has `storage_path` and no `url`; a link has `url` and no `storage_path`. Indexes: `uploaded_by`; GIN `search_vector`; trigram `title`.

**`record_links`**: an undirected link between any two linkable records, stored once.

| Column             | Type          | Rules                                                                                                       |
| ------------------ | ------------- | ----------------------------------------------------------------------------------------------------------- |
| `id`               | uuid          | PK                                                                                                          |
| `a_type`, `b_type` | `record_type` | not null; `initiative`, `communication`, `decision`, `document`, `contact`, `department`, `finance_request` |
| `a_id`, `b_id`     | uuid          | not null                                                                                                    |
| `note`             | text          |                                                                                                             |
| `created_at`       | timestamptz   | not null, default now()                                                                                     |
| `created_by`       | uuid          | → `members`, default current member                                                                         |

Checks: canonical order `(a_type, a_id) < (b_type, b_id)`; unique `(a_type, a_id, b_type, b_id)`. Index: `(b_type, b_id)`. Trigger `record_links_normalize` swaps ends into canonical order, rejects self links and missing records (`SG006`), so linking from either side yields the same row and "remove" deletes it for both pages. Linkable tables have an `after delete` trigger that removes their links (service-role maintenance only; the UI never hard-deletes).

#### Personal workspace, notifications, jobs, reports

**`notebook_entries`**: `id` uuid PK; `owner_id` not null → `members` default current member (not grantable); `visibility` `notebook_visibility` not null default `personal` (`personal` or `shared`); `title` text ≤ 200; `body` text not null default `''`; `created_at`, `updated_at`. Index: `(owner_id, visibility, updated_at desc)`. Personal entries are readable by their owner only, through every route (section 5).

**`notifications`**:

| Column             | Type                 | Rules                                                                                                                                                                             |
| ------------------ | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | uuid                 | PK                                                                                                                                                                                |
| `recipient_id`     | uuid                 | not null, → `members`                                                                                                                                                             |
| `event`            | `notification_event` | not null; see section 9                                                                                                                                                           |
| `title`            | text                 | not null                                                                                                                                                                          |
| `body`             | text                 |                                                                                                                                                                                   |
| `url`              | text                 | not null, app-relative (`/initiatives/INI-0042`)                                                                                                                                  |
| `subject_type`     | text                 | `initiative`, `task`, `communication`, `update_request`                                                                                                                           |
| `subject_id`       | uuid                 |                                                                                                                                                                                   |
| `actor_id`         | uuid                 | → `members`; null for the job                                                                                                                                                     |
| `created_at`       | timestamptz          | not null, default now()                                                                                                                                                           |
| `read_at`          | timestamptz          | the only column a recipient can update                                                                                                                                            |
| `email_status`     | `email_status`       | not null, default `skipped`; `pending`, `sent`, `skipped`, `failed`                                                                                                               |
| `emailed_at`       | timestamptz          |                                                                                                                                                                                   |
| `email_error`      | text                 |                                                                                                                                                                                   |
| `email_claimed_at` | timestamptz          | when a delivery run took the pending email (task 5.1); a claim older than ten minutes is offered again                                                                            |
| `email_sent_at`    | timestamptz          | set by `mark_email_sent` once the provider accepted the message (task 6.R); a row with it is never claimed again and is finished as `sent` by the next claim                      |
| `dedupe_key`       | text                 | names what happened (`owner:<id>`, `task:<id>:<owner>`, `request:<id>`, `status:<id>:<status>:<time>`); unique with `(recipient_id, event)` where set, so retries never duplicate |

Indexes: `(recipient_id, created_at desc)`; `(recipient_id) where read_at is null`; `(created_at) where email_status = 'pending'`.

**`notification_preferences`**: PK `(member_id, event)`; `member_id` default current member; `event` `notification_event`; `email_enabled` boolean not null; `updated_at`. No row means the default: email on.

**`calendar_feeds`** (D10): `member_id` PK → `members`; `token_hash` text not null unique (SHA-256 of the private ICS token); `created_at`; `last_accessed_at`.

**`reminder_log`** (D6): one row per reminder, escalation or due-soon notice. `id`; `kind` `reminder_kind` (`due_soon`, `reminder`, `escalation`); `subject_type` `reminder_subject` (`initiative`, `task`, `finance_request`); `subject_id` uuid; `period_key` text (task: its `due_date`; initiative: its `last_update_at` as ISO text); `overdue_since` date; `recipient_id` not null → `members`; `notification_id` → `notifications`; `created_at`. Unique `(kind, subject_type, subject_id, period_key, recipient_id)` makes the job idempotent. Indexes: `(subject_type, subject_id)`; `(recipient_id, created_at desc)`.

**`saved_reports`** (task 7.2): `id`; `owner_id` not null default current member; `name` not null 1-120; `description`; `definition` jsonb not null, object (a whitelisted shape validated by Zod; never SQL); `created_at`, `updated_at`. Index: `owner_id`.

**`autofill_calls`** (D11): `id`; `member_id` default current member; `model` text not null; `file_type`; `input_tokens`, `output_tokens` integer ≥ 0; `succeeded` boolean not null; `error_code`; `feature` text not null, default `autofill`, `autofill` or `minutes` (task 12.1: minutes processing logs here too, so both share one monthly count); `created_at`. Index: `created_at`.

**`audit_log`**: the initiative changelog, communication history and access changes.

| Column                       | Type           | Rules                                                                                       |
| ---------------------------- | -------------- | ------------------------------------------------------------------------------------------- |
| `id`                         | bigint         | PK, generated always as identity                                                            |
| `entity_type`                | text           | not null; `initiative`, `communication`, `member`, `position`, `finance_request`, `minutes` |
| `entity_id`                  | uuid           | not null; the record whose history this is                                                  |
| `table_name`                 | text           | not null; the table that changed (`initiatives`, `initiative_owners`, ...)                  |
| `row_id`                     | uuid           | not null                                                                                    |
| `action`                     | `audit_action` | not null; `insert`, `update`, `delete`                                                      |
| `field`                      | text           | null for insert/delete; the column, or `custom_fields.<key>`                                |
| `old_value`, `new_value`     | jsonb          | raw values (whole row, minus system columns, on insert/delete)                              |
| `old_display`, `new_display` | text           | labels resolved at write time ("Planned", "Maya Chen (lead)")                               |
| `actor_id`                   | uuid           | → `members`; null = system                                                                  |
| `occurred_at`                | timestamptz    | not null, default now()                                                                     |

Indexes: `(entity_type, entity_id, occurred_at desc)`; `(actor_id, occurred_at desc)`. Written only by `private.audit_changes` (and, for links to finance requests, `private.audit_finance_links`; and `public.remove_minutes`, which writes an `entity_type = 'minutes'` row when a set of minutes is removed); no client grants. Task 3.7 renders rows as "Maya changed status from Planned to In Progress".

#### Finance (task 11.1)

Finance requests are a record type of their own, visible only with `finance_access` (section 5.2). Amounts are integer cents; the UI formats dollars.

**`finance_statuses`**: the Settings list pattern. `id` uuid PK; `label` text not null, 1-60, unique case-insensitively; `kind` `finance_status_kind` not null (`requested`, `in_review`, `approved`, `paid`, `denied`, `withdrawn`; the closed kinds are `paid`, `denied` and `withdrawn`, `private.finance_kind_is_closed`); `description` text; `sort_order` integer not null default 0; `is_default` boolean not null default false (at most one; never a closed kind, check); `is_archived` boolean not null default false; `created_at`, `updated_at`. Trigger `finance_statuses_lock_kind` (`SG003`); an entry in use can't be deleted (foreign keys from requests and actions). Seed: Requested (requested, default), Under review (in_review), Approved (approved), Paid (paid), Denied (denied), Withdrawn (withdrawn).

**`finance_requests`**:

| Column                                                 | Type        | Rules                                                                            |
| ------------------------------------------------------ | ----------- | -------------------------------------------------------------------------------- |
| `id`                                                   | uuid        | PK                                                                               |
| `ref`                                                  | text        | not null, unique; `FIN-0007` (trigger)                                           |
| `title`                                                | text        | not null, 1-200 chars                                                            |
| `description`                                          | text        | not null, non-blank; the request description                                     |
| `requested_amount_cents`                               | integer     | not null, ≥ 0                                                                    |
| `approved_amount_cents`                                | integer     | ≥ 0                                                                              |
| `status_id`                                            | uuid        | not null, → `finance_statuses`                                                   |
| `outcome_note`                                         | text        | required on entering a closed kind (trigger, `SG010`)                            |
| `po_invoice_number`                                    | text        | 1-100 chars; PO or invoice number                                                |
| `due_date`                                             | date        | due date, or payment date once paid (reminders, task 11.4)                       |
| `sga_contact_member_id`                                | uuid        | → `members`, default current member; SGA point of contact                        |
| `rso_name`                                             | text        | 1-200 chars; RSO point of contact, free text (not a directory contact)           |
| `rso_email`                                            | text        | ≤ 254 chars, one `@`                                                             |
| `is_archived`                                          | boolean     | not null, default false                                                          |
| `status_changed_at`                                    | timestamptz | not null; system (insert: `created_at`); the stall clock (task 11.4)             |
| `closed_at`                                            | timestamptz | system; set on entering a closed kind, cleared on reopening                      |
| `search_vector`                                        | tsvector    | generated: ref, title and RSO name (A), PO or invoice number and description (B) |
| `created_at`, `created_by`, `updated_at`, `updated_by` |             | as on initiatives                                                                |

Indexes: `status_id`; partial `sga_contact_member_id`; `due_date` where open (`closed_at is null`); `created_at desc`; GIN `search_vector`; trigram `title`; trigram `lower(rso_name)` (partial). Documents and related records attach through `record_links` (`finance_request` ends). Nothing is deleted; requests are archived.

**`finance_actions`**: the dated actions log.

| Column               | Type        | Rules                                                                                    |
| -------------------- | ----------- | ---------------------------------------------------------------------------------------- |
| `id`                 | uuid        | PK                                                                                       |
| `finance_request_id` | uuid        | not null, → `finance_requests` on delete cascade                                         |
| `occurred_on`        | date        | not null, default `private.app_today()`                                                  |
| `member_id`          | uuid        | → `members`, default current member; who took the action                                 |
| `note`               | text        | not null, non-blank; what was done                                                       |
| `status_id`          | uuid        | → `finance_statuses`; the status the action moved the request to (trigger), null if none |
| `created_at`         | timestamptz | not null, default now()                                                                  |
| `created_by`         | uuid        | → `members`, default current member                                                      |
| `updated_at`         | timestamptz | not null, default now()                                                                  |

Indexes: `(finance_request_id, occurred_on desc, created_at desc)`; partial `member_id`. Trigger `finance_actions_apply_status` (security invoker): an action with a `status_id` moves its request to that status in the same statement, as the caller, so row security and `SG010` apply; closing this way uses the action's note as the outcome note when the request has none (as D7's abandon reason becomes the outcome explanation); a status equal to the current one is stored as null. Actions are corrected, never deleted.

#### Meeting minutes (task 12.1)

Minutes belong to a committee and a meeting date; the AI reads them (section 14) and proposes tasks and initiatives for a person to review one by one. Nothing is created from a suggestion until a person accepts it (task 12.2). Minutes and suggestions are kept; only Leadership can remove a set of minutes (task 15.1), which deletes it with its suggestions and its file. Records already made from accepted suggestions stay.

**`meeting_minutes`**:

| Column                     | Type             | Rules                                                                                                          |
| -------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------- |
| `id`                       | uuid             | PK                                                                                                             |
| `committee_id`             | uuid             | not null, → `committees`                                                                                       |
| `meeting_date`             | date             | not null                                                                                                       |
| `title`                    | text             | not null, 1-200 chars                                                                                          |
| `document_id`              | uuid             | unique, → `documents`; the uploaded PDF, Word or text file (a `documents` row in the `documents` bucket)       |
| `pasted_text`              | text             | 1-200,000 chars; the text when the minutes were pasted. Exactly one of `document_id` and `pasted_text` (check) |
| `status`                   | `minutes_status` | not null, default `needs_review`; `needs_review` or `reviewed` (no pending suggestion left; set by trigger)    |
| `model`                    | text             | not null; the model that read them (`MINUTES_MODEL` can change over time)                                      |
| `uploaded_by`              | uuid             | → `members`, default current member                                                                            |
| `created_at`, `updated_at` |                  |                                                                                                                |

Indexes: `(committee_id, meeting_date desc)`; partial `uploaded_by`.

**`minutes_suggestions`**: one proposed task or initiative.

| Column                     | Type                        | Rules                                                                                                     |
| -------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------- |
| `id`                       | uuid                        | PK                                                                                                        |
| `minutes_id`               | uuid                        | not null, → `meeting_minutes` on delete cascade                                                           |
| `kind`                     | `minutes_suggestion_kind`   | not null; `task` or `initiative`                                                                          |
| `title`                    | text                        | not null, 1-200 chars                                                                                     |
| `description`              | text                        | not null, default empty, ≤ 5,000 chars                                                                    |
| `proposed_owner_member_id` | uuid                        | → `members`; set when the name in the minutes matched one member                                          |
| `proposed_owner_text`      | text                        | 1-200 chars; the name as written when no member matched                                                   |
| `proposed_due_date`        | date                        | only a valid date on or after the meeting                                                                 |
| `committee_id`             | uuid                        | → `committees`; the committee the minutes name for the item, else the minutes' own                        |
| `source_excerpt`           | text                        | not null, default empty, ≤ 1,000 chars; the passage the item came from                                    |
| `status`                   | `minutes_suggestion_status` | not null, default `pending`; `pending`, `accepted` or `rejected`; a decision is final                     |
| `sort_order`               | integer                     | not null, default 0; the order in the minutes                                                             |
| `created_task_id`          | uuid                        | → `tasks` on delete set null; the task made on accept (task 12.2); only for an accepted `task` suggestion |
| `created_initiative_id`    | uuid                        | → `initiatives` on delete set null; likewise for an accepted `initiative` suggestion                      |
| `decided_by`, `decided_at` |                             | system (trigger `minutes_suggestions_decide`): who and when the status left `pending`                     |
| `created_at`, `updated_at` |                             |                                                                                                           |

Indexes: `(minutes_id, sort_order)`; partial `minutes_id` where pending; partial `created_task_id`; partial `created_initiative_id`. Trigger `minutes_suggestions_decide` stamps the decision and refuses reopening (`23514`); trigger `minutes_suggestions_sync_status` (security definer) marks the minutes `reviewed` when the last pending suggestion is decided. `public.create_minutes` (section 6.4) saves a processed document in one transaction.

### 3.4 Views

All views are `security_invoker`, so the caller's RLS applies to every table underneath.

| View                      | Columns                                                                                                                           | Use                                                                                      |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `member_position_details` | assignment columns + `position_name`, `position_group`, `tier`, `committee_role`, effective `committee_id`, `is_current`, `label` | Profiles, committee pages ("Committee Chair, Academic Affairs", "Class of 2028 Senator") |
| `member_affiliations`     | `member_id`, `committee_id`, `source` (`position` or `roster`), `source_id`, `starts_at`, `ends_at`                               | Committee membership over time; committee filter on communications and tasks             |
| `initiative_committees`   | `initiative_id`, `committee_id`, `via` (`category`, `lead`, `supporter`)                                                          | **The** definition of which committees an initiative belongs to                          |
| `record_links_both`       | `link_id`, `record_type`, `record_id`, `linked_type`, `linked_id`, `note`, `created_by`, `created_at`                             | Links seen from either end                                                               |
| `contact_activity`        | `contact_id`, `last_interaction_at`, `communication_count`                                                                        | Last interaction date (computed, so it updates the moment a communication is logged)     |
| `department_activity`     | `department_id`, `last_interaction_at`, `communication_count`                                                                     | Same for departments                                                                     |

Later tasks add metric views and functions (6.1) on top of these, never a second definition of the same idea. Task 6.1's metric functions are listed at the end of section 8.

`public.outreach_brief(contact_id, department_id)` (task 3.12, security invoker) returns the "Before you reach out" brief as one jsonb document for a contact or a department: SGA members who took part (with relationship role labels and current positions), latest distinct subjects, linked initiatives, latest response, open commitments and current relationship owners. Contact and department pages read it through `getOutreachBrief`; the log form fetches it with the `loadOutreachBrief` Server Action as soon as a contact (or a pre-linked department) is chosen. It uses only existing indexes. It has no scan cap (3.R): `communicationCount` is the true total and members, topics, commitments and initiatives draw on every communication in scope. `public.related_suggestions` and `public.filter_communications` are not executable by `public`/`anon`; the log's search text `q` is matched literally (`%` and `_` are escaped).

### 3.5 Triggers and invariants

| Trigger (function)                                                              | Tables                                                                                        | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Owner task |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| `*_ref` (`private.assign_ref`)                                                  | initiatives, communications, decisions, contacts, departments, tasks, finance_requests (11.1) | Assign ref on insert; refs immutable (`SG007`)                                                                                                                                                                                                                                                                                                                                                                                                                                   | 1.2        |
| `initiatives_status_rules` (`private.initiative_status_rules`)                  | initiatives                                                                                   | The outcome rule (`SG001`); maintain `status_changed_at`, `closed_at`; insert defaults for `last_update_at`                                                                                                                                                                                                                                                                                                                                                                      | 1.2        |
| `communications_rules` (`private.communication_rules`)                          | communications                                                                                | Closing needs outcome and closure notes (`SG002`); department defaults from contact; `closed_at`                                                                                                                                                                                                                                                                                                                                                                                 | 1.2        |
| `progress_updates_touch_initiative`                                             | progress_updates                                                                              | Move `initiatives.last_update_at` forward                                                                                                                                                                                                                                                                                                                                                                                                                                        | 1.2        |
| `*_lock_kind` (`private.lock_status_kind`)                                      | initiative_statuses, communication_statuses, finance_statuses (11.1)                          | No open/closed kind change while in use (`SG003`)                                                                                                                                                                                                                                                                                                                                                                                                                                | 1.2        |
| `tasks_closure`                                                                 | tasks                                                                                         | `closed_at`, `closed_by` follow status                                                                                                                                                                                                                                                                                                                                                                                                                                           | 1.2        |
| `*_resolution` (`private.stamp_resolution`)                                     | blockers, communication_commitments                                                           | `resolved_by` (and commitments' `resolved_at`) from the session                                                                                                                                                                                                                                                                                                                                                                                                                  | 1.2        |
| `member_positions_validate`, `positions_lock_scope`                             | member_positions, positions                                                                   | Committee / class year match the position (`SG005`)                                                                                                                                                                                                                                                                                                                                                                                                                              | 1.2        |
| `custom_field_defs_lock_identity`                                               | custom_field_defs                                                                             | Key, entity, type immutable (`SG007`)                                                                                                                                                                                                                                                                                                                                                                                                                                            | 1.2        |
| `record_links_normalize`, `*_delete_links`                                      | record_links and the seven linkable tables                                                    | Canonical order, no self or dangling links (`SG006`)                                                                                                                                                                                                                                                                                                                                                                                                                             | 1.2        |
| `*_audit` (`private.audit_changes`)                                             | initiatives, initiative_owners, communications, members (update), member_positions, positions | Field-level audit rows                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 1.2        |
| `*_stamp` (`private.stamp_updated`)                                             | every table with `updated_at`                                                                 | `updated_at` (and `updated_by`)                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 1.2        |
| `initiatives_abandon_guard` (`private.guard_initiative_changes`)                | initiatives                                                                                   | Entering or leaving a `discontinued` kind needs abandon rights (`SG008`); only Leadership changes `originating_member_id` (`SG009`). Security invoker. Decided by the session's JWT, not `current_user` (which is `postgres` inside any security definer function): a session with no signed-in user (seeds, migrations) or the `service_role` is trusted; any request carrying a user's JWT is checked, including inside security definer functions and triggers (migration 10) | 1.3        |
| `initiatives_cancel_tasks` (`private.cancel_open_tasks`)                        | initiatives                                                                                   | Entering a `discontinued` status cancels the initiative's open tasks (D13). Security definer: whoever may abandon need not be able to edit each task                                                                                                                                                                                                                                                                                                                             | 16.9       |
| `*_custom_fields` (`private.validate_custom_fields`)                            | initiatives, communications, contacts, departments                                            | Values match definitions (`SG004`, DETAIL = the key); empty values (null, blank, `[]`) removed; only changed values checked, so a value whose option was removed or whose field was archived stays until changed. `custom_field_defs_guard_delete`: a definition with values can't be deleted (`23503`, archive instead); `custom_field_defs_options_valid`: 1-100 `{value, label}` options, unique slug values, select types only                                               | 3.1        |
| `finance_requests_rules` (`private.finance_request_rules`)                      | finance_requests                                                                              | Closing (entering `paid`, `denied` or `withdrawn`) needs an outcome note (`SG010`); maintain `status_changed_at`, `closed_at`                                                                                                                                                                                                                                                                                                                                                    | 11.1       |
| `finance_actions_apply_status`                                                  | finance_actions                                                                               | An action's status moves its request, as the caller (section 3.3)                                                                                                                                                                                                                                                                                                                                                                                                                | 11.1       |
| `finance_*_audit`, `record_links_finance_audit` (`private.audit_finance_links`) | finance_requests, finance_actions, record_links                                               | Field-level changelog of a request (`entity_type` `finance_request`): its fields, its actions, and documents or records attached to it or removed (labels via `private.record_label`; amounts shown in dollars)                                                                                                                                                                                                                                                                  | 11.1       |
| notification triggers (`private.notify`)                                        | initiative_owners, tasks, update_requests, initiatives                                        | Section 9                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 5.1        |
| update request resolution                                                       | progress_updates                                                                              | Resolve pending requests on the initiative                                                                                                                                                                                                                                                                                                                                                                                                                                       | 5.3        |

All trigger and helper functions are `security definer` only when they must read or write rows the caller can't, always with `set search_path = ''` and fully qualified names.

### 3.6 Spec field mapping

Every field in `SPEC.md`'s Initiative, Communication and Contact sections, and where it lives.

#### Initiative fields

| Spec field                                                             | Column(s)                                                                                 | Notes                                                                          |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Unique identifier (internal but visible)                               | `initiatives.ref`                                                                         | `INI-0042`, assigned by trigger, copyable                                      |
| Initiative Title (required)                                            | `initiatives.title`                                                                       |                                                                                |
| Description and intended objectives (required)                         | `initiatives.description`                                                                 | SMART guidance is helper text, not extra fields                                |
| Originating member (required)                                          | `initiatives.originating_member_id`                                                       | Defaults to the creator; drives abandon rights (D7)                            |
| Lead (could be an individual or a committee) (required)                | `initiative_owners.role`, `initiative_owners.member_id`, `initiative_owners.committee_id` | `role = 'lead'`; member or committee (including Executive)                     |
| Supporting members (individuals or committees)                         | `initiative_owners.role`, `initiative_owners.member_id`, `initiative_owners.committee_id` | `role = 'supporter'`                                                           |
| Creation date (internal)                                               | `initiatives.created_at`                                                                  |                                                                                |
| Start date, if applicable                                              | `initiatives.start_date`                                                                  |                                                                                |
| Target completion date (required)                                      | `initiatives.target_date`                                                                 |                                                                                |
| Current Status (required)                                              | `initiatives.status_id`, `initiative_statuses.kind`                                       | Configurable label mapped to a fixed kind                                      |
| Current progress summary                                               | `initiatives.progress_summary`                                                            | Replaced by each "Post update"; history in `progress_updates.body`             |
| Category or Area (organize by committee or "other") (required)         | `initiatives.category_id`, `categories.committee_id`                                      | Seven committee categories plus Other                                          |
| Next action(s)                                                         | `tasks.title`, `tasks.initiative_id`                                                      | Open tasks linked to the initiative                                            |
| Persons responsible for each and deadlines                             | `tasks.owner_id`, `tasks.due_date`                                                        |                                                                                |
| Blockers and support needed                                            | `blockers.description`, `blockers.support_needed`, `blockers.needs_leadership_attention`  | Open while `resolved_at` is null                                               |
| Related Departments and Contacts                                       | `record_links.a_type`, `record_links.b_type`                                              | Links to `department` and `contact` records (read through `record_links_both`) |
| Linked Communications and Initiatives                                  | `record_links_both.linked_type`, `record_links_both.linked_id`                            | Links to `communication` and `initiative` records                              |
| Notes                                                                  | `initiatives.notes`                                                                       | Documents attach through `record_links` (`document`)                           |
| Final outcome and explanation (required when completing or abandoning) | `initiatives.outcome_id`, `initiatives.outcome_explanation`                               | Outcome rule trigger (`SG001`); not asked at creation                          |
| Lessons learned                                                        | `initiatives.lessons_learned`                                                             |                                                                                |
| Handoff notes                                                          | `initiatives.handoff_notes`                                                               |                                                                                |
| Configurable fields (admins add fields without a rebuild)              | `custom_field_defs.key`, `initiatives.custom_fields`                                      | Task 3.1                                                                       |
| Changelog                                                              | `audit_log.field`, `audit_log.old_display`, `audit_log.new_display`                       | `entity_type = 'initiative'`                                                   |

#### Communication fields

| Spec field                                                    | Column(s)                                                                                                                                                          | Notes                                                      |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Unique identifier (internal but visible)                      | `communications.ref`                                                                                                                                               | `COM-0108`                                                 |
| Date and time (required)                                      | `communications.occurred_at`                                                                                                                                       | Defaults to now                                            |
| SGA member responsible (required)                             | `communications.responsible_member_id`                                                                                                                             | Defaults to the logger                                     |
| SGA members involved                                          | `communication_participants.member_id`                                                                                                                             |                                                            |
| Non-SGA Individual (required)                                 | `communications.contact_id`                                                                                                                                        | Further individuals link as `contact` records              |
| Non-SGA Affiliation/Department                                | `communications.department_id`                                                                                                                                     | Filled from the contact when blank                         |
| Communication Channel (required): email, meeting, call, other | `communications.channel_id`, `communication_channels.kind`                                                                                                         |                                                            |
| Subject and Purpose (required, brief)                         | `communications.subject`                                                                                                                                           |                                                            |
| Summary of Interaction (required, brief)                      | `communications.summary`                                                                                                                                           |                                                            |
| Response Received (if any, and who/what/when)                 | `communication_responses.responder_contact_id`, `communication_responses.responder_name`, `communication_responses.summary`, `communication_responses.received_at` | One row per response; latest feeds "Before you reach out"  |
| Current Status (required)                                     | `communications.status_id`, `communication_statuses.kind`                                                                                                          |                                                            |
| Questions or requests raised                                  | `communications.questions_raised`                                                                                                                                  |                                                            |
| Commitments made by either party                              | `communication_commitments.party`, `communication_commitments.description`, `communication_commitments.due_date`, `communication_commitments.status`               |                                                            |
| Next action                                                   | `tasks.title`, `tasks.communication_id`                                                                                                                            | A follow-up task, owner defaults to the responsible member |
| Follow-up deadline                                            | `tasks.due_date`                                                                                                                                                   | Setting it creates the follow-up task (3.9)                |
| Link to original email, meeting notes, or document            | `communications.source_url`, `documents.url`, `documents.storage_path`                                                                                             | Uploaded files are documents linked to the communication   |
| Outcome and closure notes (when marked complete)              | `communications.outcome`, `communications.closure_notes`, `communications.closed_at`                                                                               | Required on entering the closed kind (`SG002`)             |

#### Contact fields

| Spec field                                                        | Column(s)                                                                                     | Notes                                                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Name and title                                                    | `contacts.full_name`, `contacts.title`                                                        |                                                                                            |
| Department or organization                                        | `contacts.department_id`, `departments.name`, `departments.kind`                              |                                                                                            |
| Official contact information                                      | `contacts.email`, `contacts.phone`, `contacts.office_location`, `contacts.other_contact_info` | Shown as copyable text                                                                     |
| Relevant subject areas                                            | `contacts.subject_areas`                                                                      |                                                                                            |
| Associated initiatives                                            | `record_links_both.linked_id`, `communications.contact_id`                                    | Initiatives linked to the contact, plus initiatives linked to the contact's communications |
| Communication history                                             | `communications.contact_id`, `communications.occurred_at`                                     | Plus communications that link the contact; the timeline (3.11)                             |
| Outstanding requests/commitments                                  | `communication_commitments.status`, `communications.questions_raised`                         | Open commitments and open questions on the contact's communications                        |
| Last interaction date                                             | `contact_activity.last_interaction_at`                                                        | Computed from communications, so always current                                            |
| Relationship owner, if applicable (like Student Services Liaison) | `relationship_owners.member_id`, `relationship_owners.role_label`                             | On the contact, or inherited from its department                                           |
| Notes and relevant documents                                      | `contacts.notes`, `record_links.b_type`                                                       | Documents linked to the contact                                                            |

---

## 4. Accounts, invitations and sign-in

Invite only (D5). Task 1.4 builds this; the shape is fixed here.

1. **Invite.** In Settings > Members, Leadership enters an email, optional name, and positions (committee for chairs and vice chairs, class year for class senators). The server generates a 32-byte random token and calls the RPC `invite_member(p_email, p_full_name, p_positions jsonb, p_token_hash)` (security invoker; RLS requires `administer`). It creates or reuses the `members` row (status `invited`), adds `member_positions` (re-inviting a member whose invitation expired ends the positions chosen earlier that are not chosen again, so they land with exactly the positions of the latest invitation), and inserts an `invitations` row expiring after `settings.invitation_expiry_days` (14, D5). The email contains `APP_URL/invite/<token>`. Positions on an invited member grant nothing until they accept, because every permission helper requires an `active` member.
2. **Resend / revoke.** Resend replaces `token_hash`, resets `expires_at`, bumps `send_count` and `last_sent_at`. Revoke sets `revoked_at`.
3. **Redeem.** `/invite/[token]` (`src/server/invitations/redeem.ts`, service role). Opening the link only reads the invitation (`lookup_invitation`) and shows an "Accept invitation" button; the click posts a Server Action, so email scanners that prefetch links can't use the invitation up. The action hashes the token; finds the open invitation. Missing or revoked: "This invitation is no longer valid. Ask an SGA administrator to invite you." Expired: "This invitation has expired. Ask an SGA administrator to resend it." Otherwise ensure an Auth user for the email (`auth.admin.createUser({ email, email_confirm: true })` if absent), then `accept_invitation(token_hash, user_id)` (service role only) sets `members.user_id`, `status = 'active'`, `activated_at` and `invitations.accepted_at` in one transaction; create the session with `auth.admin.generateLink({ type: 'magiclink' })` and `verifyOtp({ type: 'magiclink', token_hash })` on the cookie-bound server client; redirect to `/welcome`, then `/account` (a placeholder landing page until the app shell, 2.3). The 14-day validity belongs to our token, because Supabase's own magic links expire within a day.
4. **First sign-in.** `/welcome` asks the member to confirm full name and preferred name and calls `confirm_profile(p_full_name, p_preferred_name)` (security definer, the caller's own row only), which saves the names and sets `profile_confirmed_at`. That column has no client grant, so only this RPC sets it.
5. **Returning sign-in.** `/sign-in` calls `public.sign_in_check(p_email) returns text` (security definer, granted to `anon`): `ok` (active member), `not_invited`, `invitation_pending`, `deactivated`. Only `ok` proceeds to `signInWithOtp({ email, options: { shouldCreateUser: false } })`. The email's link goes to `/auth/confirm?token_hash=...&type=magiclink` (template in `supabase/templates/magic_link.html`, set in the dashboard for hosted projects), which verifies the token on the cookie-bound client. `not_invited` shows exactly: "This email doesn't have an invitation. Ask an SGA administrator to invite you." Supabase Auth runs with `enable_signup = false` (config.toml), so the public Auth API can't create users either.
6. **Deactivate.** RPC `set_member_status(p_member_id, p_status)` (security definer, checks `administer`). Access ends on the next query because `private.current_member_id()` returns null for non-active members; the app layout sends a session whose member isn't active to `/auth/deactivated`, which signs it out. Records keep authorship: nothing references members with `on delete cascade`.
7. **Dev sign-in shortcut** (`/dev/sign-in`, 1.4): signs in seeded demo users for each tier, and only emails on `DEMO_EMAIL_DOMAIN` (`demo.sga.test`, `src/lib/demo.ts`) that belong to active members. The route handler checks `APP_ENV === 'local'` at request time and returns 404 otherwise; `route.test.ts` proves it. Demo users exist only in `seed/demo.sql` and e2e fixtures.
8. **Bootstrap.** The first Leadership member at launch is created by a person following `docs/LAUNCH.md` (10.6) with a one-off SQL function run in the Supabase SQL editor that creates the member, a President position assignment and an invitation and returns the token. Builders never run it against a remote project.

---

## 5. Permissions

### 5.1 Tiers and positions

Tiers, least to most access: **Viewer**, **Executive**, **Senator**, **Committee Lead**, **Leadership** (D1). A member's tiers are the tiers of their current positions; effective access is the **union** of those tiers' capabilities (D1). Committee-scoped capabilities apply to the committees of the member's current `committee_lead`-tier positions (`coalesce(member_positions.committee_id, positions.committee_id)`). Leadership includes administration (D3); there is no separate admin flag.

Nothing about access is cached in the JWT or session. Helpers read `member_positions` and `positions.tier` on every query, so moving a position to another tier, or ending an assignment, changes access on the member's next request with no deploy and no re-login (task 1.3 tests this).

Seeded positions (D1; task 1.5):

| Position                             | Group           | Tier           | Assignment needs | Fixed affiliation | Chair mark   |
| ------------------------------------ | --------------- | -------------- | ---------------- | ----------------- | ------------ |
| President                            | executive       | leadership     |                  | Executive         |              |
| Vice President (Exec VP)             | executive       | leadership     |                  | Executive         |              |
| Secretary                            | executive       | leadership     |                  | Executive         |              |
| Treasurer                            | executive       | executive      |                  | Executive         |              |
| Director of Communications           | executive       | executive      |                  | Executive         |              |
| Programming Chair                    | executive       | executive      |                  | Executive         |              |
| President of the Senate (POTS)       | senate_internal | leadership     |                  |                   |              |
| Vice President of the Senate (VPOTS) | senate_internal | leadership     |                  |                   |              |
| Committee Chair                      | senate_internal | committee_lead | committee        |                   | `chair`      |
| Committee Vice Chair                 | senate_internal | committee_lead | committee        |                   | `vice_chair` |
| Caucus Senator                       | senate_external | senator        |                  |                   |              |
| Class of YYYY Senator                | senate_external | senator        | class year       |                   |              |
| KSAS Senator                         | senate_external | senator        |                  |                   |              |
| WSE Senator                          | senate_external | senator        |                  |                   |              |
| RSO Senator                          | senate_external | senator        |                  |                   |              |
| SGA Advisor                          | advisor         | viewer         |                  |                   |              |
| LEED Director                        | advisor         | viewer         |                  |                   |              |

Vice Chairs have the same committee powers as Chairs (D1 default) because both positions grant the `committee_lead` tier.

### 5.2 Final access matrix

The brief's matrix, settled. "Key" is the capability name in `src/lib/permissions.ts` and in SQL.

| Capability                                                                                                                                                                                                              | Viewer                        | Executive                                                    | Senator                                                      | Committee Lead                                               | Leadership                  | Key                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------ | --------------------------- | --------------------------------------------------------------------------- |
| Home, Initiatives, Communications, Committees, Contacts and Departments tabs (read all records)                                                                                                                         | view                          | view                                                         | view                                                         | view                                                         | view                        | `view_records`                                                              |
| Create initiative (D2)                                                                                                                                                                                                  | no                            | no                                                           | yes                                                          | yes                                                          | yes                         | `create_initiative`                                                         |
| Edit initiative                                                                                                                                                                                                         | no                            | no                                                           | if originator, lead or supporter                             | + initiatives of own committees                              | any                         | `edit_owned_initiative`, `edit_committee_initiative`, `edit_any_initiative` |
| Abandon ("delete") initiative (D7)                                                                                                                                                                                      | no                            | no                                                           | originated only                                              | originated only                                              | any                         | `abandon_own_initiative`, `abandon_any_initiative`                          |
| Log communication, contact, department, decision, follow-up, document; link records                                                                                                                                     | no                            | yes                                                          | yes                                                          | yes                                                          | yes                         | `log_records`                                                               |
| Request an update from an owner                                                                                                                                                                                         | no                            | no                                                           | no                                                           | own committees                                               | any                         | `request_update_committee`, `request_update_any`                            |
| Calendar and Follow-Ups                                                                                                                                                                                                 | own items                     | own items                                                    | own items                                                    | own items                                                    | everyone's                  | `view_all_calendars`                                                        |
| Own Senator report in My Work (D4)                                                                                                                                                                                      | no                            | no                                                           | yes                                                          | yes                                                          | yes                         | `own_senator_report`                                                        |
| Committee report in Committees tab (D4)                                                                                                                                                                                 | no                            | no                                                           | no                                                           | own committees                                               | any                         | `committee_report_own`, `committee_report_any`                              |
| Reports and Analytics tab (D4)                                                                                                                                                                                          | no                            | no                                                           | no                                                           | no                                                           | yes                         | `reports_tab`                                                               |
| Settings and Administration: members, positions, invitations, terms, committees, statuses, outcomes, categories, channels, fields, reminders, branding, autofill (D3)                                                   | no                            | no                                                           | no                                                           | no                                                           | yes                         | `administer`                                                                |
| Committee roster                                                                                                                                                                                                        | no                            | no                                                           | no                                                           | own committees                                               | any                         | `manage_committee_roster` (Leadership via `administer`)                     |
| Assign relationship owners (liaisons)                                                                                                                                                                                   | no                            | no                                                           | no                                                           | yes                                                          | yes                         | `assign_relationship_owners`                                                |
| Edit or close others' communications, tasks, decisions, documents; remove any link                                                                                                                                      | no                            | no                                                           | no                                                           | no                                                           | yes                         | `edit_any_record`                                                           |
| Personal notebook                                                                                                                                                                                                       | owner only                    | owner only                                                   | owner only                                                   | owner only                                                   | owner only                  | none: no capability reaches it                                              |
| Shared notebook                                                                                                                                                                                                         | own                           | own                                                          | own                                                          | own                                                          | own + read everyone's       | `read_shared_notebooks`                                                     |
| Finance tab and finance requests: see, create and edit requests, their actions log, documents and links; finance statuses in Settings are Leadership's (`administer`) (task 11.1)                                       | with a Finance position       | with a Finance position                                      | with a Finance position                                      | with a Finance position                                      | yes                         | `finance_access`                                                            |
| Meeting minutes and their suggested items: upload (`log_records`), read (the uploader, anyone affiliated with the committee, or `edit_any_record`) (task 12.1), remove (`edit_any_record`: Leadership only) (task 15.1) | read if affiliated; no upload | upload; read own and the committees they are affiliated with | upload; read own and the committees they are affiliated with | upload; read own and the committees they are affiliated with | upload, read and remove all | `log_records`, `edit_any_record`                                            |

`TIER_CAPABILITIES` (cumulative):

- `viewer`: `view_records`
- `executive`: viewer + `log_records`
- `senator`: executive + `create_initiative`, `edit_owned_initiative`, `abandon_own_initiative`, `own_senator_report`
- `committee_lead`: senator + `edit_committee_initiative`, `request_update_committee`, `committee_report_own`, `manage_committee_roster`, `assign_relationship_owners`
- `leadership`: every capability, including `edit_any_initiative`, `abandon_any_initiative`, `request_update_any`, `view_all_calendars`, `committee_report_any`, `reports_tab`, `administer`, `edit_any_record`, `read_shared_notebooks`, `finance_access`
- not a tier's alone: `finance_access` is also held by anyone with a current position in the Finance committee, of any tier (note 7)

How the ambiguous cells were settled:

1. **Editing as an owner** covers member owners and members of an owner committee (a committee-led initiative is led by its members), plus the originator. The originator is included so a Senator can add owners right after creating an initiative and because D7 already trusts them to abandon it. Executive and Viewer tiers can't edit even when listed as owners; admins can move a position to another tier if that's wrong for them.
2. **"Own items" in Calendar and Follow-Ups** scopes that tab: its calendar, Upcoming, Overdue and Completed lists, and the ICS feed. Next actions and follow-ups linked to an initiative, communication, contact or department (D12) are part of that record (spec: "Next action(s) – Persons responsible for each and deadlines"), so everyone who can see the record sees them there. Tasks with no linked record are visible only to their owner, their creator and Leadership.
3. **Shared notebook** means for every tier: the owner reads and writes; Leadership also reads (spec: "Overall – visible to exec/senate leadership"). Personal entries are owner-only for everyone, including Leadership, by every route: tables, search (never indexed) and exports (never exported).
4. **Abandon** is any transition into, or out of, a `discontinued` kind, by any route (abandon action, status field, kanban drop, post update). The originator (Senator and Committee Lead tiers) or Leadership may do it; a lead who isn't the originator may not (D7). Completing (`done`) needs only edit rights.
5. **Reports access** (D4) gates features, not data: every tier can read the underlying records. Report and metric functions still check the capability and raise for anyone else, so the gate holds at the database.
6. **Executive tier** logs communications, contacts, departments, decisions, follow-ups and documents (D1) and may edit what they logged; they cannot create, edit or abandon initiatives, or post progress updates.
7. **Finance** (SGA, 2026-11-05) is for Finance committee members and Leadership only. `finance_access` is Leadership's by tier, and `private.current_capabilities()` adds it for anyone holding a current position whose committee (the assignment's, or the position's fixed affiliation) is the Finance committee, of any tier: Finance's Chair and Vice Chair by default, and any position an administrator affiliates with Finance. Being on the Finance roster without a position does not grant it, and neither does an Executive-affiliated position such as Treasurer; administrators give access by assigning a Finance position. The Finance committee is the standing committee with slug `finance` (`private.finance_committee_id()`). Without `finance_access` a member reads and writes nothing finance: requests, actions, statuses, their changelog, links with a finance end, and documents attached only to finance requests. Attaching documents or linking records also needs `log_records`, as everywhere, so a Viewer-tier Finance position reads and edits requests and logs actions but attaches nothing. Task 11.6 adds this row to the end-to-end matrix (`e2e/helpers/matrix.ts`, `ROWS_WITHOUT_UI_YET` until then); `supabase/tests/58-finance.test.sql` proves every cell in the database.
8. **Closing an initiative** (D13). Entering a `discontinued` status by any route cancels the initiative's open next actions (trigger `initiatives_cancel_tasks`); reopening does not restore them, and completing cancels nothing. Blockers on `done` and `discontinued` initiatives stay on the record but stop counting as unresolved. The Initiatives page and its CSV open on "All initiatives" for every member (D14).

### 5.3 Row rules by table

"Editor" means `private.can_edit_initiative(initiative_id)`. Every rule also requires an active member (all helpers return false otherwise); `anon` has no grants.

| Table                                                                                                                    | Select                                                                                                                                                    | Insert                                                                                                                | Update                                                                                                                        | Delete                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `members`                                                                                                                | `view_records`, or own row                                                                                                                                | `administer`                                                                                                          | own row (name columns) or `administer`; status only through `set_member_status`                                               | none                                                                                                                                                              |
| `positions`, `committees`, `terms`                                                                                       | `view_records`                                                                                                                                            | `administer`                                                                                                          | `administer`                                                                                                                  | none (archive)                                                                                                                                                    |
| `member_positions`                                                                                                       | `view_records`                                                                                                                                            | `administer`                                                                                                          | `administer` (end it)                                                                                                         | none                                                                                                                                                              |
| `committee_memberships`                                                                                                  | `view_records`                                                                                                                                            | `administer`, or `manage_committee_roster` for a committee they lead                                                  | same                                                                                                                          | none (`left_at`)                                                                                                                                                  |
| `invitations`                                                                                                            | `administer`                                                                                                                                              | `administer`                                                                                                          | `administer`; `with check` requires `revoked_by` to be null or the caller (the one grantable actor column)                    | none                                                                                                                                                              |
| `settings`                                                                                                               | `view_records`                                                                                                                                            | none (seeded)                                                                                                         | `administer`                                                                                                                  | none                                                                                                                                                              |
| `escalation_recipient_positions`                                                                                         | `view_records`                                                                                                                                            | `administer`                                                                                                          | none                                                                                                                          | `administer`                                                                                                                                                      |
| `initiative_statuses`, `outcomes`, `categories`, `communication_channels`, `communication_statuses`, `custom_field_defs` | `view_records`                                                                                                                                            | `administer`                                                                                                          | `administer`                                                                                                                  | `administer`, if unused (FKs refuse otherwise)                                                                                                                    |
| `initiatives`                                                                                                            | `view_records`                                                                                                                                            | `create_initiative` and originator is self (Leadership: anyone)                                                       | editor; abandon guard (`SG008`); originator change Leadership only (`SG009`)                                                  | none (D7)                                                                                                                                                         |
| `initiative_owners`                                                                                                      | `view_records`                                                                                                                                            | editor                                                                                                                | editor                                                                                                                        | editor                                                                                                                                                            |
| `progress_updates`                                                                                                       | `view_records`                                                                                                                                            | editor                                                                                                                | author only                                                                                                                   | none                                                                                                                                                              |
| `blockers`                                                                                                               | `view_records`                                                                                                                                            | editor                                                                                                                | editor                                                                                                                        | none                                                                                                                                                              |
| `update_requests`                                                                                                        | `view_records`                                                                                                                                            | `request_update_any`, or `request_update_committee` and the initiative is in a committee they lead                    | none (resolved by trigger)                                                                                                    | none                                                                                                                                                              |
| `tasks`                                                                                                                  | owner, creator, `view_all_calendars`, or linked to an initiative, communication, contact or department                                                    | `log_records`                                                                                                         | owner, creator, `edit_any_record`, editor of the linked initiative, or `can_edit_communication` of the linked communication   | none (cancel)                                                                                                                                                     |
| `departments`, `contacts`                                                                                                | `view_records`                                                                                                                                            | `log_records`                                                                                                         | `log_records` (shared directory)                                                                                              | none (archive)                                                                                                                                                    |
| `relationship_owners`                                                                                                    | `view_records`                                                                                                                                            | `assign_relationship_owners`                                                                                          | same                                                                                                                          | none (end)                                                                                                                                                        |
| `communications`                                                                                                         | `view_records`                                                                                                                                            | `log_records`                                                                                                         | `can_edit_communication`: creator, responsible member, participant, or `edit_any_record`                                      | none                                                                                                                                                              |
| `communication_participants`, `communication_responses`, `communication_commitments`                                     | `view_records`                                                                                                                                            | `can_edit_communication`                                                                                              | `can_edit_communication`                                                                                                      | participants: `can_edit_communication`                                                                                                                            |
| `decisions`                                                                                                              | `view_records`                                                                                                                                            | `log_records`                                                                                                         | creator (still holding `log_records`) or `edit_any_record`                                                                    | none                                                                                                                                                              |
| `documents`                                                                                                              | `can_read_document` (a document attached only to finance requests: uploader, Leadership, `finance_access`)                                                | `log_records`                                                                                                         | uploader (still holding `log_records`) or `edit_any_record`                                                                   | none (archive)                                                                                                                                                    |
| `record_links`                                                                                                           | `view_records`; a link with a `finance_request` end: `finance_access` only                                                                                | `log_records`, and a `document` end must pass `can_read_document`, and a `finance_request` end needs `finance_access` | none                                                                                                                          | creator (still holding `log_records`), `edit_any_record`, or editor of an initiative end; a link with a `finance_request` end: `finance_access` and `log_records` |
| `notebook_entries`                                                                                                       | owner; or `visibility = 'shared'` and `read_shared_notebooks`                                                                                             | owner (the default; not grantable)                                                                                    | owner                                                                                                                         | owner                                                                                                                                                             |
| `notifications`                                                                                                          | recipient                                                                                                                                                 | none (database only)                                                                                                  | recipient (`read_at` only)                                                                                                    | none                                                                                                                                                              |
| `notification_preferences`                                                                                               | owner                                                                                                                                                     | owner                                                                                                                 | owner                                                                                                                         | owner                                                                                                                                                             |
| `calendar_feeds`                                                                                                         | owner                                                                                                                                                     | none (`reset_calendar_token` RPC)                                                                                     | none                                                                                                                          | none                                                                                                                                                              |
| `reminder_log`                                                                                                           | recipient or `view_all_calendars`                                                                                                                         | none (job)                                                                                                            | none                                                                                                                          | none                                                                                                                                                              |
| `saved_reports`                                                                                                          | `reports_tab`                                                                                                                                             | `reports_tab`                                                                                                         | owner with `reports_tab`                                                                                                      | owner with `reports_tab`                                                                                                                                          |
| `autofill_calls`                                                                                                         | own rows, or `administer`                                                                                                                                 | `log_records`, own row                                                                                                | none                                                                                                                          | none                                                                                                                                                              |
| `audit_log`                                                                                                              | `view_records` for `initiative` and `communication` entities; `administer` for `member`, `position` and `minutes`; `finance_access` for `finance_request` | none (trigger)                                                                                                        | none                                                                                                                          | none                                                                                                                                                              |
| `finance_statuses`                                                                                                       | `finance_access`                                                                                                                                          | `administer`                                                                                                          | `administer`                                                                                                                  | `administer`, if unused (FKs refuse otherwise)                                                                                                                    |
| `finance_requests`, `finance_actions`                                                                                    | `finance_access`                                                                                                                                          | `finance_access`                                                                                                      | `finance_access`; closing needs an outcome note (`SG010`)                                                                     | none (archive requests; correct actions)                                                                                                                          |
| `meeting_minutes`                                                                                                        | uploader, anyone affiliated with the committee (`member_affiliations`: position or roster, current), or `edit_any_record`                                 | `log_records`, as the uploader; a `document_id` must be a document the caller uploaded                                | uploader with `log_records`, or `edit_any_record` (title and meeting date only)                                               | `edit_any_record` through `remove_minutes` only (task 15.1)                                                                                                       |
| `minutes_suggestions`                                                                                                    | `can_read_minutes` (as the minutes)                                                                                                                       | `log_records`, only on the caller's own minutes                                                                       | a reader with `log_records`, while pending (decide, or edit title, description, owner, due date, committee); final after that | none (reject instead; removed with their minutes)                                                                                                                 |

Notes on the rules as built (task 1.3, `supabase/migrations/20261030000007_rls_policies.sql`):

- Where a creator or uploader may edit what they logged (communications, decisions, documents, links), they must still hold `log_records`, so a member whose position moves to the Viewer tier becomes read-only, as the tier says. Task owners are the exception: anyone assigned a task can close it, whatever their tier.
- A member always reads their own `members` row, so the shell can show their name even with no current position.
- Linking a document needs read access to it, so nobody can publish someone else's unattached upload by linking it to a record.
- `with check` clauses that call a helper (`can_edit_initiative(id)` and friends) see the rows as they were before the statement. So an editor may change a field that takes the row out of their own reach (a Committee Lead recategorizing their committee's initiative into another committee); they simply can't edit it afterwards. Changes that would grant rights (adding your own committee as an owner, adding yourself as a participant) are refused, because the check runs before the new row exists.

### 5.4 Helper functions (task 1.3)

All in schema `private` with `set search_path = ''`; those that read tables are `stable security definer` (the pure ones, `tier_capabilities`, `all_capabilities` and `document_folder_id`, are `immutable`). Defined in `supabase/migrations/20261030000006_permission_helpers.sql`. Policies call them wrapped in a scalar subquery, `(select private.has_capability('log_records'))`, so Postgres evaluates them once per statement instead of once per row.

| Function                                              | Returns  | Meaning                                                                                                                                                                                                                                                            |
| ----------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `private.current_member_id()`                         | uuid     | Active member for `auth.uid()`, else null (in `schema-design.sql`)                                                                                                                                                                                                 |
| `private.current_tiers()`                             | `tier[]` | Tiers of the current member's current positions                                                                                                                                                                                                                    |
| `private.tier_capabilities(tier)`                     | text[]   | Immutable mirror of `TIER_CAPABILITIES`; a test compares it with `permissions.ts`                                                                                                                                                                                  |
| `private.has_capability(text)`                        | boolean  | Any current tier has the capability                                                                                                                                                                                                                                |
| `private.lead_committee_ids()`                        | uuid[]   | Committees of current `committee_lead`-tier positions                                                                                                                                                                                                              |
| `private.is_committee_lead(uuid)`                     | boolean  | The committee is in `lead_committee_ids()`                                                                                                                                                                                                                         |
| `private.my_committee_ids(timestamptz default now())` | uuid[]   | All affiliations at that time (`member_affiliations`)                                                                                                                                                                                                              |
| `private.can_edit_initiative(uuid)`                   | boolean  | `edit_any_initiative`; or `edit_committee_initiative` and an `initiative_committees` row is a lead committee; or `edit_owned_initiative` and (originator, member owner, or affiliated with an owner committee)                                                     |
| `private.can_abandon_initiative(uuid)`                | boolean  | `abandon_any_initiative`, or `abandon_own_initiative` and originator                                                                                                                                                                                               |
| `private.can_edit_communication(uuid)`                | boolean  | `edit_any_record`, or `log_records` and (creator, responsible member, or participant)                                                                                                                                                                              |
| `private.can_read_document(uuid)`                     | boolean  | Uploader, `edit_any_record`, `view_records` and linked to a record other than a document or finance request, or `finance_access` and linked to a finance request (11.1) A minutes file (12.1) is read by whoever reads its minutes and never through a record link |
| `private.document_is_attached_to_shared_record(uuid)` | boolean  | Linked to a record that isn't a document or a finance request (11.1)                                                                                                                                                                                               |
| `private.document_is_attached_to_finance(uuid)`       | boolean  | Linked to a finance request (11.1)                                                                                                                                                                                                                                 |
| `private.finance_committee_id()`                      | uuid     | The standing committee with slug `finance` (11.1)                                                                                                                                                                                                                  |
| `private.holds_finance_position()`                    | boolean  | The caller holds a current position, of any tier, whose committee is Finance; `current_capabilities()` then adds `finance_access` (11.1)                                                                                                                           |
| `private.finance_kind_is_closed(finance_status_kind)` | boolean  | Immutable: `paid`, `denied` or `withdrawn` (11.1)                                                                                                                                                                                                                  |
| `private.can_read_minutes(uuid)`                      | boolean  | `edit_any_record`, or the minutes' uploader, or affiliated with the minutes' committee (`my_committee_ids()`) (12.1)                                                                                                                                               |
| `private.document_is_minutes(uuid)`                   | boolean  | The document is the file of some minutes (12.1)                                                                                                                                                                                                                    |
| `private.can_read_minutes_document(uuid)`             | boolean  | The caller can read the minutes that own the document (12.1)                                                                                                                                                                                                       |
| `private.record_label(record_type, uuid)`             | text     | A linked record's ref and title (a document's title), for the finance changelog (11.1)                                                                                                                                                                             |
| `private.all_capabilities()`                          | text[]   | Every capability (Leadership's set). `has_capability` raises `22023` for a name not in it, so a misspelt capability fails loudly                                                                                                                                   |
| `private.current_position_assignments()`              | table    | `(position_id, tier, committee_id)` of the caller's current assignments: the one definition of "current"                                                                                                                                                           |
| `private.current_capabilities()`                      | text[]   | Union of the current tiers' capabilities, plus `finance_access` for a Finance position (11.1), in canonical order                                                                                                                                                  |
| `private.can_request_update(uuid)`                    | boolean  | `request_update_any`, or `request_update_committee` and the initiative belongs to a lead committee (`update_requests` insert)                                                                                                                                      |
| `private.can_manage_roster(uuid)`                     | boolean  | `administer`, or `manage_committee_roster` and a lead committee (`committee_memberships`)                                                                                                                                                                          |
| `private.can_view_committee_report(uuid)`             | boolean  | `committee_report_any`, or `committee_report_own` and a lead committee; 7.1's report functions raise unless it is true                                                                                                                                             |
| `private.document_is_attached(uuid)`                  | boolean  | A link joins the document to a record that isn't another document                                                                                                                                                                                                  |
| `private.initiative_status_kind(uuid)`                | kind     | A status's kind, for the abandon guard                                                                                                                                                                                                                             |
| `private.document_folder_id(text)`                    | uuid     | The document id from an object name `<id>/<file>`, or null when malformed (never raises inside a policy)                                                                                                                                                           |
| `private.can_upload_document_object(text)`            | boolean  | Storage insert: `log_records`, and no other member's document row or object uses that folder                                                                                                                                                                       |
| `private.can_read_document_object(text, text)`        | boolean  | Storage select: `can_read_document(folder)`; before the document row exists, the uploader (`owner_id`) and `edit_any_record`                                                                                                                                       |
| `private.can_manage_document_object(text, text)`      | boolean  | Storage update/delete: `edit_any_record`, or the document's uploader with `log_records` while the document is not attached to a record; before the row exists, the uploader                                                                                        |
| `public.my_access()`                                  | jsonb    | `{ member_id, tiers, capabilities, lead_committee_ids, committee_ids }` for the app shell and route guards                                                                                                                                                         |

`src/lib/permissions.ts` exports `TIERS`, `TIER_LABELS`, `CAPABILITIES`, `TIER_CAPABILITIES`, `capabilitiesFor(tiers)`, `parseAccess(json)` (the `my_access()` result as an `Access`), `can(access, capability, scope?)` (with a `{ committeeIds }` scope, a committee-scoped capability is also satisfied by its "any" counterpart), and the record-level mirrors `canEditInitiative`, `canAbandonInitiative` and `canEditCommunication`. `permissions.test.ts` checks `TIER_CAPABILITIES` against `private.tier_capabilities`, the Key column above, and every capability named in the migrations. The app reads `my_access()` once per request (React `cache`) and uses it only to hide or show UI and to guard routes; the database enforces.

### 5.5 RLS patterns

- One policy per operation per table, named `<table>_<op>_<who>` (for example `initiatives_update_editor`). `authenticated` only; no policies for `anon`.
- `using` for select/update/delete, `with check` for insert/update. Update policies repeat the rule in `with check` so a row can't be moved out of the caller's reach.
- Row-dependent checks call a helper with the row's key (`private.can_edit_initiative(id)`). Index every column those helpers filter on (done in the schema).
- Rules that compare old and new values (abandon, originator changes) are `before update` triggers, because policies can't see the old row.
- Security definer RPCs re-check permissions explicitly; they never rely on RLS.
- `security_invoker` views only; never a view that bypasses RLS.
- pgTAP tests switch identity with `set local role authenticated` and `set local request.jwt.claims = '{"sub": "<user uuid>"}'`. The shared fixture `supabase/tests/fixtures/rls.psql` (included with `\ir`, so pg_prove doesn't run it as a test) creates one member per tier and the records the tests act on, plus `tests.can_as(member, sql)`, which runs a statement as that member and rolls it back. `10-access-matrix.test.sql` checks every cell of 5.2 for every tier, each with a control that runs the same statement with RLS bypassed so no "cannot" passes vacuously; `11` to `15` cover helpers, tier changes, row rules and the negative cases in 5.8.

### 5.6 Storage policies (task 1.3)

- **`documents` bucket** (private, 50 MB cap, MIME allow-list in `schema-design.sql`). Object names are `<document id>/<file name>`; `private.document_folder_id(name)` reads the id and returns null for a malformed name, so a stray object can't make a policy raise. `select`: `can_read_document(folder)`, so a file is readable by exactly the people who can read its document and the records it is attached to. `insert`: `log_records`, and no other member's `documents` row or object already uses that folder. `update`/`delete`: `edit_any_record`, or the document's uploader (still holding `log_records`) only while the document is not attached to any record; once attached, only Leadership replaces or deletes the file (D7, nothing hard-deleted). Because 3.10 uploads the file before saving the `documents` row, an object whose row doesn't exist yet is readable, replaceable and deletable by the person who uploaded it (`storage.objects.owner_id`) and by `edit_any_record`.
- **`branding` bucket** (public, 2 MB, PNG/JPEG/WebP; no SVG). `select`: public. `insert`/`update`/`delete`: `administer`. The logo appears on the sign-in page and in emails, so it must be public.

### 5.7 Anonymous entry points

`anon` reads no tables. Its only database entry points are security definer functions that return the minimum: `public.sign_in_check(email)` (1.4), `public.public_branding()` returning `logo_path` (1.4), `public.calendar_feed(token)` (5.4). Each is granted to `anon` explicitly; every other function has `EXECUTE` revoked from `anon` and `PUBLIC`.

### 5.8 Negative cases task 1.3 must test

Besides every positive cell above:

- Viewer: cannot insert communications, contacts, departments, decisions, tasks, documents or links; cannot create or edit initiatives.
- Executive: can log, but cannot create an initiative, edit one even when listed as an owner, post a progress update, or request an update.
- Senator: cannot edit an initiative they don't originate or own; cannot abandon an initiative they lead but didn't originate, including by setting a discontinued status or dropping on that column; cannot request updates; cannot read another member's standalone task; cannot read `invitations` or `saved_reports`; cannot write settings, lists, positions or member positions; cannot read another member's shared notebook.
- Committee Lead: can edit and request updates on their committee's initiatives but not another committee's; can manage only their own committee's roster.
- Leadership: cannot read any personal notebook entry; cannot write `audit_log`, `reminder_log` or `notifications`; cannot delete an initiative; cannot record another member as an invitation's `revoked_by`.
- Everyone: cannot write actor or system columns (column grants); cannot change a ref; an invited-but-not-accepted member and a deactivated member with a still-valid JWT see nothing; `anon` sees nothing.
- Moving a position to another tier changes that member's access immediately, in the same session.

---

## 6. Application patterns

### 6.1 Supabase clients

- `src/lib/supabase/server.ts`: `createClient()` for Server Components, Server Actions and route handlers, cookie-bound through `@supabase/ssr`, anon key plus the user's session. All app reads and writes use it.
- `src/lib/supabase/browser.ts`: browser client, only where a component must call Supabase directly (file uploads to Storage).
- `src/lib/supabase/admin.ts`: service role, `import "server-only"`, imported only by `src/server/jobs/**` and `src/server/invitations/**` (ESLint-enforced).
- `src/proxy.ts`: refreshes the session cookie and redirects signed-out visitors to `/sign-in`. It verifies the token locally with `getClaims()` (hosted projects sign with ES256; local Supabase signs with a shared secret, so there it still calls the Auth server) and makes no database call. A session revoked elsewhere therefore stays readable until its token expires, as it already did at the database.
- `src/app/auth/deactivated/route.ts`: where the app layout and page guards send a session with no active member. It confirms that with `my_access()`, signs out and redirects to `/sign-in?error=deactivated`. A database error is never treated as "not a member".

### 6.2 Zod schemas

`src/lib/schemas/<entity>.ts` exports the schemas forms and actions share (Zod 4):

```ts
// src/lib/schemas/initiative.ts
import { z } from "zod";

// A lead or supporter: a member or a committee (Executive included).
export const ownerRefSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("member"), memberId: z.uuid() }),
  z.object({ kind: z.literal("committee"), committeeId: z.uuid() }),
]);

export const initiativeCreateSchema = z.object({
  title: z.string().trim().min(1, "Give it a title").max(200),
  description: z.string().trim().min(1, "Describe what it should achieve"),
  originatingMemberId: z.uuid(),
  lead: ownerRefSchema,
  supporters: z.array(ownerRefSchema).default([]),
  targetDate: z.iso.date(),
  statusId: z.uuid(),
  categoryId: z.uuid(),
  startDate: z.iso.date().optional(),
  customFields: z.record(z.string(), z.unknown()).default({}),
});
export type InitiativeCreate = z.infer<typeof initiativeCreateSchema>;
```

- Field names are camelCase in TypeScript; the action maps them to snake_case columns or RPC payload keys in one place.
- Messages are plain sentences shown inline by the form engine (2.4).
- Rules the database also enforces (outcome on close, closure notes) are mirrored with `.superRefine` so users see them before submitting; the database stays the authority.
- Custom fields: `customFieldsSchema(defs, { initial })` (3.1, `src/lib/schemas/custom-fields.ts`) builds a schema from definitions at runtime. Forms keep custom fields under `customFields` (`toFormValues(defs, record.custom_fields)`), render them with `CustomFieldInputs`, and save the output (every active key, `null` to clear) in the record's insert/RPC or with `setCustomFieldValues`. Ids from the database are validated with `z.guid()`: the demo seed's ids are valid Postgres uuids but not RFC 4122 variants, which `z.uuid()` refuses.
- Filters: `src/lib/schemas/filters.ts` (section 7).

### 6.3 Server Actions

One file per feature in `src/server/actions/`, `"use server"`. Every action:

1. Takes `unknown` input and parses it with the shared schema.
2. Uses the session client; never the service role; never accepts actor IDs from the client (database defaults fill them).
3. Makes **one transaction**: a single statement, or an RPC when more than one row changes.
4. Maps database errors with `toActionError` and returns, never throws, for expected failures.
5. Revalidates the paths it affects and returns what the UI needs (usually `{ id, ref }`).

```ts
// src/lib/action-result.ts
export type ActionError = {
  code:
    | "invalid"
    | "forbidden"
    | "not_found"
    | "conflict"
    | DomainErrorKey
    | "unknown";
  message: string;
  fieldErrors?: Record<string, string[]>;
};
export type ActionResult<T> =
  { ok: true; data: T } | { ok: false; error: ActionError };

// src/server/actions/initiatives.ts
("use server");
export async function createInitiative(
  input: unknown,
): Promise<ActionResult<{ id: string; ref: string }>> {
  const parsed = initiativeCreateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("create_initiative", { p: toCreatePayload(parsed.data) })
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/initiatives");
  return { ok: true, data };
}
```

An update that matches no row returns zero rows rather than an error under RLS; actions check the affected count and return `not_found` (which also covers "not allowed to see it").

### 6.4 RPCs for multi-row writes

Postgres functions in `public`, `security invoker` (so RLS applies) unless noted, `set search_path = ''`, payload `p jsonb` already validated by Zod, `EXECUTE` granted to `authenticated` and revoked from `anon`:

| Function                                                                                                            | Task | Does                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create_initiative(p jsonb)` → `(id, ref)`                                                                          | 3.6  | Initiative + lead + supporters                                                                                                                                                                                                                                                                                                                                                    |
| `abandon_initiative(p_initiative_id, p_outcome_id, p_reason)`                                                       | 3.6  | Security definer; checks `can_abandon_initiative`; sets the first `discontinued` status, outcome and explanation                                                                                                                                                                                                                                                                  |
| `update_initiative(p jsonb)` → `(id, ref)`                                                                          | 3.6  | Security invoker; changes only the keys present; replaces lead, further leads and supporters as a set when `lead` is present                                                                                                                                                                                                                                                      |
| `post_progress_update(p jsonb)` → `(id, ref, update_id, task_id)`                                                   | 3.7  | Security invoker; update + new `progress_summary` + optional status/outcome + optional next-action task; editors only (RLS), SG001 and the abandon guard (SG008) apply                                                                                                                                                                                                            |
| `default_period()` → `(period_from, period_to)`                                                                     | 3.8  | Section 7's default period: the term containing today, else the latest ended term, else the last 120 days                                                                                                                                                                                                                                                                         |
| `filter_initiatives(p_filters, p_scope, p_custom)` → `initiatives`                                                  | 3.8  | Security invoker; the initiatives matching the shared filters (`private.parse_filters`), a view scope (`all`, `led`, `involving`, `committee`) and custom field filters. The Table, Kanban and Recently Completed views call it                                                                                                                                                   |
| `log_communication(p jsonb)` → `(id, ref)`                                                                          | 3.9  | Communication + participants + commitments + follow-up task + links                                                                                                                                                                                                                                                                                                               |
| `add_communication_response(p jsonb)` → `(id, status_changed)`                                                      | 3.9  | Security invoker; a response (who, what, when) and, with `mark_responded`, the move from awaiting response to the first responded status                                                                                                                                                                                                                                          |
| `filter_communications(p_filters, p_extra, p_custom)` → `communications`                                            | 3.9  | Security invoker; the communications matching the shared filters (section 7), `p_extra` (`status` and `channel` id lists, `q` text) and custom field filters. The Communications list calls it                                                                                                                                                                                    |
| `invite_member(...)`, `set_member_status(...)`                                                                      | 1.4  | Section 4                                                                                                                                                                                                                                                                                                                                                                         |
| `confirm_profile(p_full_name, p_preferred_name)`                                                                    | 1.4  | Security definer; own row only; names + `profile_confirmed_at`                                                                                                                                                                                                                                                                                                                    |
| `reset_calendar_token()` → text                                                                                     | 5.4  | Security definer; returns the raw token once                                                                                                                                                                                                                                                                                                                                      |
| `set_custom_field_values(p_entity, p_record_id, p_values)`                                                          | 3.1  | Merge custom field values into one record (`null` clears); RLS decides who may edit; `P0002` when none updated                                                                                                                                                                                                                                                                    |
| `match_custom_fields(p_entity, p_filter)` → setof uuid                                                              | 3.1  | Ids the caller can read matching custom field filters (section 7)                                                                                                                                                                                                                                                                                                                 |
| `reorder_config_list(p_list, p_ids)` → integer                                                                      | 3.1  | `sort_order` = position, for the editable lists and `custom_field_defs` (whitelisted table names)                                                                                                                                                                                                                                                                                 |
| `set_config_list_default(p_list, p_id)`                                                                             | 3.1  | Move a list's single default (statuses, channels, communication statuses)                                                                                                                                                                                                                                                                                                         |
| `search(p_query, p_types, p_limit)`                                                                                 | 4.2  | Security invoker; section 10                                                                                                                                                                                                                                                                                                                                                      |
| metric functions                                                                                                    | 6.1  | Section 8                                                                                                                                                                                                                                                                                                                                                                         |
| `run_reminders(p_now)`, `claim_pending_emails(p_limit)`                                                             | 5.x  | Granted to `service_role` only                                                                                                                                                                                                                                                                                                                                                    |
| `create_minutes(p_committee_id, p_meeting_date, p_title, p_model, p_pasted_text, p_document, p_suggestions)` → uuid | 12.1 | Security invoker; the minutes' `documents` row (when a file), the minutes and every suggestion in one transaction, so a failure saves nothing                                                                                                                                                                                                                                     |
| `similar_open_records(p_titles)` → idx, record_type, id, ref, title, status_label, score                            | 12.2 | Security invoker; up to three open initiatives or open tasks per title whose title is a close trigram match (similarity 0.45 or more), for the duplicate warning                                                                                                                                                                                                                  |
| `accept_minutes_suggestion(p_suggestion_id, p_edit, p_record)` → kind, id, ref                                      | 12.2 | Security invoker; locks a pending suggestion, creates the task (insert) or the initiative (`create_initiative`, so its audit rows are written) and marks the suggestion accepted with the link, in one transaction                                                                                                                                                                |
| `remove_minutes(p_minutes_id)` → storage_path                                                                       | 15.1 | Security definer; requires `edit_any_record` (`42501` otherwise). Deletes the record links of the minutes' document, the minutes (suggestions cascade) and the `documents` row, writes the `entity_type = 'minutes'` audit row, and returns the stored file's object path for the Server Action to remove from Storage. Tasks and initiatives made from accepted suggestions stay |

### 6.5 Queries

`src/server/queries/<feature>.ts`, `import "server-only"`, session client, typed with `Database` from `src/lib/database.types.ts`.

- Select explicit columns; join with PostgREST embedding or call a view or function.
- Lists take the shared filters object (section 7), paginate (50 rows default; keyset on `(sort column, id)` for long lists), and return `{ rows, total }`.
- Wrap per-request reads in React `cache()`; don't cache across requests (permissions and settings change live).
- Metrics and reports call the 6.1 functions; they never recompute a definition in TypeScript.

### 6.6 Errors

`src/lib/db-errors.ts` maps Postgres errors to `ActionError`:

| SQLSTATE            | Code                     | Message shown                                              |
| ------------------- | ------------------------ | ---------------------------------------------------------- |
| `42501`             | `forbidden`              | "You don't have permission to do that."                    |
| `23505`             | `conflict`               | "That already exists." (refined per constraint name)       |
| `23503`             | `invalid`                | "That refers to a record that no longer exists."           |
| `23514`, `22P02`    | `invalid`                | Field-level when the constraint name identifies the column |
| `SG001`             | `outcome_required`       | "Choose an outcome and explain it before closing."         |
| `SG002`             | `closure_required`       | "Add an outcome and closure notes before closing."         |
| `SG003` ... `SG010` | their keys (section 3.1) | The exception's message, which is written for people       |
| anything else       | `unknown`                | "Something went wrong. Your input is kept; try again."     |

### 6.7 End-to-end timing tests

Several requirements are times: the outreach panel within 500 ms, the palette under 300 ms, the dashboard under 1 s, and the routine tasks under 20 s, 30 s or a minute. Wall-clock assertions are only meaningful on an idle server; with two parallel workers and a dev server that compiles on demand they failed intermittently while passing alone. So they are isolated, without changing any threshold:

- A test that asserts a time is tagged `@perf` (`PERF` from `e2e/helpers/perf.ts`) and guards the assertion with `if (enforcesTiming())`, which is true only in the `perf` Playwright project. The thresholds stay in the specs, next to the flow they measure.
- Project `chromium` runs every spec in parallel, tagged tests included: they prove the behaviour, and the timing is recorded but not judged. Project `perf` (`playwright.config.ts`: `grep: /@perf/`, `fullyParallel: false`, `dependencies: ['chromium']`) re-runs only the tagged tests afterwards, one worker, nothing else running.
- `pnpm test:e2e` (`scripts/e2e.mjs`) runs `chromium` then `perf` with `--workers=1` (the worker count is global in Playwright, so it takes two invocations) and fails if either fails. Extra arguments go to both steps. `pnpm test:e2e:perf` runs the timing tests alone.
- Each perf test warms what it measures (a throwaway sample before the measured ones); `e2e/global-setup.ts` has compiled every route and the `chromium` run has exercised each flow. Perf tests use the same per-spec users as before, and run when no other spec is.

---

## 7. Shared filter contract

Every list, dashboard card, chart and report accepts the same filters, kept in the URL so views can be shared and reloaded.

```ts
// src/lib/schemas/filters.ts
export const filtersSchema = z.object({
  from: z.iso.date().optional(), // default: start of the current term
  to: z.iso.date().optional(), // default: end of the current term
  committee: z.array(z.uuid()).default([]), // committees.id, Executive included
  member: z.array(z.uuid()).default([]), // members.id ("Senator or individual")
  status: z.array(z.uuid()).default([]), // initiative_statuses.id
  outcome: z.array(z.uuid()).default([]), // outcomes.id
  department: z.array(z.uuid()).default([]), // departments.id
  contact: z.array(z.uuid()).default([]), // contacts.id ("stakeholder")
});
export type Filters = z.infer<typeof filtersSchema>;
```

- **URL**: `?from=2026-08-24&to=2026-12-18&committee=<id>,<id>&member=<id>&status=<id>&outcome=<id>&department=<id>&contact=<id>`. `src/lib/filters.ts` exports `parseFilters(searchParams)` and `toSearchParams(filters)`. Views add their own params (`view`, `scope`, `sort`, `q`, `page`, `metric`) without touching these.
- **SQL**: functions accept the same object as `p_filters jsonb` with the same keys (`private.parse_filters` turns it into typed values once).
- **Combination**: values within a dimension are OR; dimensions are AND; an empty list means no constraint.
- **Default period**: the term whose dates contain today (local); if none, the most recently ended term; if there are no terms, the last 120 days.
- **Previous period** (for "change vs previous"): the previous term when the period is exactly a term; otherwise the same number of days ending the day before `from`.
- **Card click-through**: lists accept `metric=<key>`; the list then shows exactly the IDs the metric function returns for the same filters, so a card's count always equals the length of the list it opens.

How each dimension applies:

| Filter      | Initiatives                                                                                | Communications                                                                                                                            | Tasks                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Date range  | Active in the period: created on or before `to`, not closed before `from`                  | `occurred_at` in the period (log lists); open-state metrics use "occurred on or before `to`, not closed before `from`"                    | Created on or before `to`, not closed before `from`; due-date views filter `due_date`      |
| Committee   | A row in `initiative_committees` (category's committee, or a lead/supporter committee)     | Linked to an initiative matching the committee, or the responsible member was affiliated with it at `occurred_at` (`member_affiliations`) | Linked initiative or communication matches, or the owner is currently affiliated           |
| Member      | Originator, or a member lead or supporter                                                  | Responsible member or participant                                                                                                         | Owner                                                                                      |
| Status      | `status_id` in the list (cards may also pass a kind)                                       | Not applied (communications have their own status list, a list-specific `commStatus` param)                                               | Not applied                                                                                |
| Outcome     | `outcome_id` in the list                                                                   | Not applied                                                                                                                               | Not applied                                                                                |
| Department  | Linked to the department, to a contact in it, or to a communication whose department it is | `department_id`, or linked to the department                                                                                              | Linked initiative or communication matches, or linked to the department or a contact in it |
| Stakeholder | Linked to the contact, or to a communication whose contact it is                           | `contact_id`, or linked to the contact                                                                                                    | Linked initiative or communication matches, or linked to the contact                       |

When a filter doesn't apply to a card or list, the filter bar says so ("Status and outcome apply to initiatives only") instead of silently ignoring it. Directory pages have their own filters (kind, subject area, search); the shared filters apply to the timelines and counts on them.

**Custom field filters** (task 3.1) extend the contract for the entity a list shows. In the URL each field is one `cf.<key>` param whose form follows the field's type: select, multi-select and member fields `cf.season=fall,spring` (any of); text and URL fields `cf.code=sga` (case-insensitive contains); number and date fields `cf.budget=10..500`, `cf.vote_on=2026-11-01..` (inclusive range, either end optional); checkboxes `cf.public=yes|no` (unset counts as no). `src/lib/custom-fields/filters.ts` parses and writes them (`parseCustomFieldFilters(params, defs)`, `writeCustomFieldFilters`); only active fields count. In SQL the same object is `p_filter` (`{"season": {"op": "any", "values": [...]}, ...}`) for `public.custom_fields_match(custom_fields, p_filter)`, the one definition every list, metric and report uses; PostgREST lists narrow with `matchCustomFieldIds(entity, filters)` (`public.match_custom_fields`) and `.in("id", ids)`. Conditions on different fields are ANDed, like the other dimensions.

`src/lib/filters.ts` (`parseFilters`, `toSearchParams`, `filtersToJson`) and `src/lib/schemas/filters.ts` (`filtersSchema`) are the TypeScript side; `private.parse_filters` is the SQL side, and the filter bar (`src/components/filters/filter-bar.tsx`) reads and writes the URL for every list. Initiative views also take `view` (`table`, `kanban`, `completed`), `sort` (`target`, `-target`), `cols` (visible table columns, standard ids and `cf.<key>`) and `page`.

Tasks (task 6.1): `public.filter_tasks(p_filters jsonb, p_extra jsonb)` applies the "Tasks" column above (security invoker). `p_extra` takes `status` (`open`, `done`, `cancelled`), `due_from` and `due_to` (inclusive). Its committee, department and stakeholder rules call `filter_initiatives` and `filter_communications` with that one dimension and any date, so "the linked initiative or communication matches" means exactly what those lists mean. The department rule also matches a task linked to the department or to one of its contacts, and the stakeholder rule one linked to the contact (task 16.5).

The Communications list (task 3.9) takes `commStatus` (communication status ids), `channel` (channel ids), `q` (text in the reference, subject or summary) and `page`; the shared status and outcome filters are marked as not applying to it.

Initiative views also take `scope` (task 3.8): `led` (member lead is me), `involving` (originator, member owner, affiliated with an owner committee, or owner of a task on it), `committee` (in a committee I lead), `all`.

---

## 8. Metric definitions

Notation: `P = [from, to]` in local dates; `local(x)` = `private.local_date(x)`; `today` = `private.app_today()`; **open** initiative = status kind not `done`/`discontinued`; `N` = `settings.overdue_update_days`; "in period" for initiatives = `local(created_at) <= to and (closed_at is null or local(closed_at) >= from)`. Every metric applies the shared filters (section 7) and returns its value **and the matching record IDs** (`table (value numeric, ids uuid[])`, or one such row per group).

| Key                        | Shown as                              | Counts                                                                                                                                                                   |
| -------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `initiatives_total`        | Total initiatives in period           | Initiatives in period                                                                                                                                                    |
| `initiatives_in_progress`  | In progress                           | In period and current kind `active` or `attention`                                                                                                                       |
| `initiatives_completed`    | Completed                             | Kind `done` and `local(closed_at)` in P                                                                                                                                  |
| `initiatives_discontinued` | Abandoned / discontinued (reports)    | Kind `discontinued` and `local(closed_at)` in P                                                                                                                          |
| `initiatives_created`      | Created (reports)                     | `local(created_at)` in P                                                                                                                                                 |
| `roadblocks`               | Roadblocks needing Exec attention     | Open, in period, and kind `attention` or an open blocker with `needs_leadership_attention`                                                                               |
| `overdue_updates`          | Overdue updates                       | Open, in period, and `local(last_update_at) + N <= today` (no progress update for N days, D6)                                                                            |
| `unowned`                  | Without owners (Needs attention)      | Open, in period, and no lead that is a committee or an active member                                                                                                     |
| `blockers_open`            | Unresolved blockers (Needs attention) | Blockers with `resolved_at` null on initiatives in period whose status is not `done` or `discontinued` (IDs are blocker IDs)                                             |
| `communications_active`    | Active communications                 | Status kind not `closed`, `local(occurred_at) <= to`                                                                                                                     |
| `communications_pending`   | Pending departmental responses        | Active and status kind `awaiting_response`                                                                                                                               |
| `followups_overdue`        | Overdue follow-ups                    | Tasks with `status = 'open'`, `due_date < today`, created on or before `to`                                                                                              |
| `avg_days_to_close`        | Average time to close                 | Mean of `local(closed_at) - coalesce(start_date, local(created_at))` in days, over initiatives of kind `done` or `discontinued` closed in P (reports also split by kind) |

The dashboard's seven cards are: total, in progress, completed, roadblocks, overdue updates, active communications (with pending responses as its second number), overdue follow-ups. "Needs attention" groups: `overdue_updates`, `blockers_open`, `communications_pending`, `followups_overdue`, `unowned`.

**Senator report** (member M; led and supported always separate):

- Initiatives led / supported: M is a member lead / supporter; in period.
- Current workload: open initiatives led, open initiatives supported, open tasks owned (now, ignoring the period).
- Completed with outcomes: led or supported, kind `done`, closed in P; outcome label and explanation.
- Discontinued with reasons: same for `discontinued`; the explanation is the reason.
- Communications logged: responsible member M, `occurred_at` in P (participations listed separately).
- Follow-ups completed: tasks owned by M, `status = 'done'`, `local(closed_at)` in P.
- Outstanding tasks: owned by M, open.
- Progress updates submitted: authored by M, `created_at` in P.
- Contributions to collaborative initiatives: initiatives in period with two or more owners (members or committees) where M is an owner; per initiative, M's progress updates, communications M was responsible for that link to it, and tasks M completed on it.

**Committee report** (committee C):

- Active: open initiatives in period matching C (`initiative_committees`).
- Completed with outcomes: matching C, kind `done`, closed in P.
- Workload by member: for each member currently affiliated with C: open initiatives led, supported, and open tasks.
- Outstanding actions: open tasks linked to initiatives matching C.
- Cross-committee collaborations: initiatives in period matching C and at least one other committee.
- External communications: communications matching C (section 7) in P.
- **Progress against committee goals**: a committee's goals for a period are the initiatives matching C whose `target_date` falls in P; each initiative is a SMART goal (spec, "Operational Accountability"). Shows total, done, discontinued, on track (open, `target_date >= today`, update not overdue, kind not `attention`), at risk (open and kind `attention`, overdue update, or `target_date < today`), and progress = done ÷ (total − discontinued).

**Organization reports** (7.1): portfolio by status (initiatives in period grouped by status and kind); created, completed and discontinued in P; completion and outcome distributions (closed in P by kind and outcome); by committee (an initiative counts under each committee it matches) and by policy area (category); overdue updates; average time to close.

**Task 6.1 as built** (migration `20261031000025_metrics.sql`; TypeScript `src/lib/metrics.ts` for keys, labels and row shapes, `src/server/queries/metrics.ts` for the reads). Every function is `security invoker` and granted to `authenticated` only (not `anon`), so row security decides which records are counted: a number never includes a record the caller cannot read (a Viewer's overdue follow-ups are the linked tasks they can see; Escalated marks follow `reminder_log`'s own visibility). Every row is `(key, group_key, value, ids)`; `group_key` is null for a single number and names the group otherwise; `ids` are sorted and are the records `value` counts, except for averages, where `ids` are the initiatives averaged.

| Function                                                                            | Returns                                                                                                                          | Read through                                                             |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `public.metrics(p_filters jsonb, p_custom jsonb, p_keys text[], p_now timestamptz)` | The organization-wide keys below; `p_keys` narrows (null = all)                                                                  | `getMetrics`, `getMetricIds` (one key: what a `metric=<key>` list shows) |
| `public.dashboard_cards(p_filters, p_custom, p_now)`                                | `(key, value, ids, previous_value, previous_from, previous_to)` for the seven cards plus `communications_pending`, in card order | `getDashboardCards` (adds labels and the change)                         |
| `public.senator_report_metrics(p_member uuid, p_filters, p_now)`                    | Senator report keys (own member id or `committee_report_any`, else `42501`; computed by `private.senator_report_core`, task 6.R) | `getSenatorReportMetrics`                                                |
| `public.committee_report_metrics(p_committee uuid, p_filters, p_now)`               | Committee report keys                                                                                                            | `getCommitteeReportMetrics`                                              |
| `public.previous_period(p_from date, p_to date)`                                    | `(period_from, period_to)`, section 7's rule                                                                                     | `getPreviousPeriod`                                                      |
| `public.filter_tasks(p_filters, p_extra)`                                           | `setof tasks` (section 7)                                                                                                        | the follow-up cards' list                                                |

**Task 6.4 as built** (Committees tab; migration `20261031000027_committee_report_access.sql`). `public.committee_report_metrics` now raises `42501` unless `private.can_view_committee_report(committee)` (Leadership for any committee, a Committee Lead for their own); the computation moved unchanged to `private.committee_report_core`. `/committees` redirects a Committee Lead of exactly one committee (not Leadership) to `/committees/<id>`; `/committees?all=1` always shows the index, which lists the eight committees with active (`initiatives_in_progress`) and overdue (`overdue_updates`) counts that link to `/initiatives?committee=<id>&metric=<key>`. A committee page has `?tab=` Members (default), Initiatives (`view=kanban` for the board), Communications, and for the committee's leads and Leadership Assignments and Report; the report is read only when the Generate button adds `report=1`, for the `from`/`to` period. Members are active members with a current position there (`member_position_details.is_current`, so Executive-group positions count) or an open roster row.

- **Parameters.** `p_filters` is the shared filter object (section 7; missing dates take `default_period()`). `p_custom` holds custom field filters per entity, `{"initiative": {...}, "communication": {...}}`, each passed to that list RPC's own `p_custom`. `p_now` (default `now()`) fixes the clock for "today" and overdue, as `run_reminders` does, so tests use a fixed date. The TypeScript side validates with Zod (`metricsParamsSchema` and siblings; ids with `z.guid()`) before calling.
- **One definition.** Initiative metrics start from `filter_initiatives(p_filters)`, communication metrics from `filter_communications` (with `from` opened to any date: "occurred on or before `to`"), follow-up metrics from `filter_tasks`. So a card's IDs are exactly what the matching list returns for the same filters; `supabase/tests/46-metrics.test.sql` checks this for every card, under each filter dimension, as Leadership, a Viewer and a Senator.
- **Organization keys** (`public.metrics`): the table above, plus `overdue_updates_escalated` and `followups_overdue_escalated` (the overdue items with an escalation row in `reminder_log` for their current `period_key`: `last_update_at` in UTC ISO for initiatives, via `private.initiative_period_key`; `due_date` for tasks), `followups_due_soon` (open, due between today and today + `settings.due_soon_days`), and the grouped keys `status_distribution` (group: status id), `kind_distribution` (kind), `outcome_distribution` (outcome id, closed in P), `closed_by_kind` (kind), `avg_days_to_close_by_kind` (kind), `by_committee` (committee id; via `initiative_committees`, so an initiative counts under each committee it belongs to) and `by_category` (category id). `avg_days_to_close` is rounded to one decimal and is null when nothing closed.
- **Previous period** (`dashboard_cards`): the same definitions over `previous_period(from, to)`, seen from the previous period's last day (or today, if earlier). Records' current statuses and `last_update_at` are used, since status history is not replayed.
- **Senator report keys** (member dimension replaced by `p_member`, other dimensions apply): `led`, `supported` (in P), `workload_led`, `workload_supported`, `workload_tasks` (open, any date), `completed`, `discontinued` (led or supported, closed in P), `communications_logged`, `communications_participated`, `followups_completed`, `tasks_outstanding`, `progress_updates` (progress update ids), `collaborations` (initiative ids), and per collaboration (group = initiative id) `collaboration_updates`, `collaboration_communications`, `collaboration_tasks`.
- **Committee report keys** (committee dimension replaced by `p_committee`): `active`, `completed`, `outstanding` (task ids), `cross_committee`, `communications`, `goals_total`, `goals_done`, `goals_discontinued`, `goals_on_track`, `goals_at_risk`, `goals_progress` (done ÷ (total − discontinued), four decimals, null when nothing counts; `ids` are the done initiatives), and per active member currently affiliated with the committee (group = member id) `workload_led`, `workload_supported`, `workload_tasks`.
- **Access.** The functions do not decide who may open a report (D4 is enforced by the pages: 6.3, 6.4, 7.1); they only ever count what the caller can read.
- **Performance** (demo data, `explain analyze`): all organization metrics together about 16 ms, `dashboard_cards` about 17 ms, `senator_report_metrics` about 13 ms, `committee_report_metrics` about 22 ms. The existing indexes suffice, so no index was added.

**Task 7.1 as built** (Standard reports; no migration, every number is a row of the 6.1 functions; `src/app/(app)/reports/page.tsx`, `src/app/(app)/report-records/page.tsx`, `src/components/reports/`, `src/lib/reports.ts`, `src/server/queries/report-records.ts`). `/reports` (Leadership only, `reports_tab`, the layout guard) has `?report=organization` (default), `senator` or `committee` with the shared filter bar and period (URL state); the Senator and committee reports take `?subject=<member or committee id>` from a picker and the picker's choice replaces the filter bar's member (or committee) dimension, which is greyed out. A report generates when opened (about 20 ms). **One rendering module** (`src/components/reports/`: `report-parts.tsx` for the panel, bar chart with text alternative, measures table and linked counts; `senator-report.tsx`, `committee-report.tsx`, `organization-report.tsx`) serves the Reports tab, My Work's Senator report and the committee page's report, so the surfaces read the same. **Every number links to the records behind it**: the organization report uses the Home Dashboard's `metric=<key>` (and `group=<id>`) lists (`organizationHref`); every other number (the average time to close, anything in a Senator or committee report) opens `/report-records?report=<type>&key=<key>&group=<id>&subject=<id>` plus the filters, which calls the same metric function and shows exactly the `ids` it returns (initiatives, tasks, communications or progress updates), so the list's length is the number. That page lets in anyone the report functions let in (a Senator's own report, a committee's leads, Leadership: `42501` becomes the access screen; the organization records need `reports_tab`) and its Back link returns to the surface the number came from. Print: `data-print="hide"` on the shell, `print:hidden` on the controls, a print-only header, white paper whatever the theme (`@media print` in `globals.css`); the Print button calls `window.print()`. PDF and file exports are task 7.3. `supabase/tests/51-reports.test.sql` proves the report numbers equal the dashboard's (every card against `public.metrics`, for Leadership, a Senator and a Viewer, under several filters; grouped numbers add up to their totals; a committee's completed equals the dashboard's for that committee), and `e2e/reports.spec.ts` compares `/reports` with the Home Dashboard in the browser.

**Task 7.2 as built** (Custom report builder; migration `20261031000030_report_builder.sql`; `src/lib/report-builder.ts`, `src/lib/schemas/report-definition.ts`, `src/lib/report-definition-edit.ts`, `src/lib/report-preview.ts`, `src/server/queries/report-builder.ts`, `src/server/actions/report-builder.ts`, `src/components/report-builder/`, `src/app/(app)/reports/builder/`). The Reports tab's fourth tab, **Custom** (`/reports/builder`, a saved one at `/reports/builder/<id>`; the reports layout guard covers both; `ReportTabs` now lives in `src/components/reports/report-tabs.tsx`). **A report is a definition, never SQL**: `{version: 1, entity, mode: "list" | "summary", columns | groupBy (≤2, date buckets day/month/year, at most one list-valued grouping) + measures (≤6: count, sum, avg, min, max), where (≤10 conditions: field, op, value), filters (the shared contract, section 7), custom (custom field filters), sort (≤3, by an output), limit (1-500, default 100), display: {kind: table | bar, measure}}`. Records: initiatives, communications, tasks, members, committees, departments; the fields of each (and `cf.<key>` for an active custom field of initiatives, communications or departments) are one catalog, `REPORT_FIELDS` in TS and `private.report_catalog()` in SQL, kept identical by `src/lib/report-builder.test.ts`. **Two validators, one compiler.** The app validates with a strict Zod schema built from the active custom field definitions (unknown keys, names, ops, values outside a field's choices, sorts not among the outputs are refused); `public.run_report(p_definition, p_now)` (security invoker; `reports_tab` or `42501`) validates again in `private.report_compile` and compiles with `format()` from fixed catalog fragments: names reach the SQL only as catalog fragments or `%I`/`%L` (a custom field key, regex-checked, as `%L`), and condition values never enter the text (the statement reads `$1 -> 'where' -> i -> 'value'` at run time). Invalid definitions raise `22023` with a sentence for people. `private.report_execute` picks the rows with the list RPCs (`filter_initiatives(…, 'all', custom)`, `filter_communications`, `filter_tasks`), or for members, committees and departments the row dimension of the filters, with the other filters shaping the counts exactly as the Senator and committee reports do (`$7`–`$12`: initiatives in the period and of any date, communications, open tasks, tasks done). Every fragment is a correlated subquery on the row (no cross joins); hard limits: 500 rows or groups, 20 columns, 20,000 characters, and the `authenticated` role's `statement_timeout` (8 s). The result is `{rows, total, columns, entity, mode, limit, period}`; list rows carry `id`, `ref`, `v`, `k` (option ids) and `cells` (the ids behind each count), summary rows `k`, `v` and `ids` (the records in the group). The preview strips `ids`/`cells` (`toPreview`); **task 7.3's exports call `runReport(definition)`** and get the same rows. **Live preview**: each edit is validated in the browser and sent to the `previewReport` Server Action 350 ms after the last change; only the latest answer is shown, the first is rendered on the server. **Saved reports** (`saved_reports`): `createSavedReport`, `updateSavedReport` (name and/or definition), `deleteSavedReport` (Undo re-creates it), Duplicate ("Copy of …"); row security lets anyone with `reports_tab` read them and only the owner change or delete one. A saved definition is re-validated on every open and run; one that no longer validates (an archived custom field) opens as the record type's default with a notice. Status values show as `StatusBadge`, dates through `src/lib/dates.ts`, the bar chart is `BarChart` with its text alternative; print hides the controls. Proofs: `supabase/tests/52-report-builder.test.sql` rebuilds the 7.1 numbers (status portfolio, by category, by committee, outcomes, the scalar cards, a Senator's row, a committee's row) with matching ids, refuses hostile definitions (notebook entries, `auth.users`, injected names, archived fields, oversized limits) and runs a seeded fuzz of 300 definitions (half valid, half hostile mutations of 24 kinds), each as Viewer, Senator, Committee Lead and Leadership (non-Leadership also hit the `run_report` gate), checking every returned id is readable by that member and no compiled statement names the notebook, `auth` or catalog functions; `e2e/report-builder.spec.ts` covers build, live preview, save, rename, reopen, refusal (access screen and `42501`), 375 px, keyboard and the chart's text alternative; `src/lib/report-builder.test.ts` adds a seeded Zod fuzz (300 valid accepted, 300 mutations refused).

**Task 6.3 as built** (no migration; `src/app/(app)/my-work/page.tsx`, `src/components/my-work/`, `src/server/queries/my-work.ts`, `src/server/queries/notebook.ts`, `src/server/actions/notebook.ts`). My Work is one read-only page of existing queries plus the notebook. "Assigned" is `filter_initiatives(p_scope = 'involving')` with the member filter set to the viewer and any date, open ones only; "overdue update" is the 6.1 metric `overdue_updates` (via `metric_initiatives`) for the same member, so the page and the Home Dashboard agree. Overdue follow-ups are the member's own open tasks past due (`listTasks({ ownerId })`), editable in place (Mark done, due date through `setTaskDueDate`). Update requests are the pending ones on initiatives the member can edit (`PendingUpdateRequests`, now with a per-row `initiative` and `action`); "Post update" opens the +New sheet for that initiative (`ActionSheet`), and posting clears the overdue flag and the requests. The quick-log bar opens the +New sheets for Log communication, Record meeting outcome, Add follow-up and Post update. The Senator report calls `getSenatorReportMetrics` for the signed-in member with the period from `?from&to` (table, bar chart with a text alternative, closed initiatives with outcomes, collaborations); it is shown to holders of `own_senator_report`. Export or print of the report is task 7.x.

**Notebook.** Notes autosave through `saveNotebookEntry` (create on first text, update after; Zod with `z.guid()`; `owner_id` is never sent, the column default sets it) 800 ms after the last keystroke, on blur and when the tab is hidden, one save at a time; the indicator reads Saving, then Saved. Leadership (`read_shared_notebooks`) also sees other members' shared notes, read-only (`listSharedByOthers` asks for `visibility = 'shared'` explicitly). Only `src/server/queries/notebook.ts` and `src/server/actions/notebook.ts` name `notebook_entries`: `src/server/notebook-privacy.test.ts` fails if search, calendar, an API route or an export (`src/server/exports/`, task 7.x and 10.x) names it, and `supabase/tests/48-notebook-privacy.test.sql` checks that no database function or view reads it and that Leadership counts no personal entry. `e2e/my-work.spec.ts` checks the page, `/api/search` and a direct Leadership query.

**Task 6.2 as built** (migration `20261031000026_metric_lists.sql`; `src/lib/metric-links.ts`). A card, Needs attention group or chart segment opens its list with `metric=<key>` (and `group=<id>` for a grouped metric) plus the same shared filters (`metricHref`, `parseMetricParam`). The list reads the records through one of four security-invoker functions that take the metric's IDs from `public.metrics` and return the rows themselves, so a list keeps its columns, embeds and ordering and no IDs travel in a URL:

| Function                                                                                      | Keys                                                                                                                                                                                                             | List                                                                            |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `public.metric_initiatives(p_key, p_filters, p_custom, p_group, p_now)` → `setof initiatives` | initiative scalars; `blockers_open` (as the blockers' initiatives); grouped `status_distribution`, `kind_distribution`, `outcome_distribution`, `closed_by_kind`, `by_committee`, `by_category` (group required) | `/initiatives` (scope does not apply)                                           |
| `public.metric_blockers(p_filters, p_custom, p_now)` → `setof blockers`                       | `blockers_open`                                                                                                                                                                                                  | Needs attention                                                                 |
| `public.metric_communications(p_key, …)` → `setof communications`                             | `communications_active`, `communications_pending`                                                                                                                                                                | `/communications` (`commStatus` and `channel` still narrow; `q` does not apply) |
| `public.metric_tasks(p_key, …)` → `setof tasks`                                               | `followups_overdue`, `followups_overdue_escalated`, `followups_due_soon`                                                                                                                                         | `/calendar` (a "From the Home Dashboard" list above the calendar)               |

A wrong key or a missing group raises `22023`. `supabase/tests/47-metric-lists.test.sql` checks each list equals the metric's IDs as Leadership, a Senator and a Viewer. The Home Dashboard (`src/app/(app)/page.tsx`, reads in `src/server/queries/dashboard.ts`) starts the cards, the metrics, the five Needs attention lists, recently completed and upcoming deadlines in parallel and streams each section behind its own Suspense boundary; on demo data the whole document completes in about 0.4 s on the dev server (`e2e/dashboard.spec.ts` asserts a median under 1 s).

---

## 9. Reminders, escalation, notifications and email

**Scheduling.** In production, `pg_cron` with `pg_net` in Supabase calls two app routes with `Authorization: Bearer <CRON_SECRET>` (URL and secret kept in Supabase Vault; `docs/LAUNCH.md` sets it up):

- `POST /api/jobs/reminders` daily at 13:00 UTC (morning in Baltimore): runs `run_reminders(now())` with the service role, then delivers emails.
- `POST /api/jobs/email` every 5 minutes: delivers pending notification emails.

The job logic is SQL (`run_reminders`) so pgTAP can test it with a fixed clock; emails are rendered by React Email in the app, which is why the scheduler calls a route rather than doing everything in `pg_cron`. Vercel Cron isn't used because its free tier runs at most daily.

**`run_reminders(p_now timestamptz)`** (task 5.2; idempotent; `service_role` only):

1. `today = app_today(p_now)`; read `settings`.
2. **Initiatives**: each open initiative with `overdue_since = local(last_update_at) + overdue_update_days <= today`. `period_key = last_update_at` (ISO). Reminder recipients: active member leads, plus current `committee_lead`-tier holders for each lead committee.
3. **Tasks**: each open task with `due_date < today`. `overdue_since = due_date + 1`; `period_key = due_date`. Recipient: the owner, if active.
4. **Reminder**: insert `reminder_log (kind 'reminder')` per recipient `on conflict do nothing`; only newly inserted rows create a notification (`initiative_update_overdue` or `task_overdue`). One reminder per overdue period (D6).
5. **Escalation**: when `today >= overdue_since + escalation_delay_days`, the same for every active holder of a current position listed in `escalation_recipient_positions` (`kind 'escalation'`, event `escalated`). Delay 0 escalates in the same run as the reminder (D6).
6. **Due soon**: open tasks with `due_date` between `today` and `today + due_soon_days`: `kind 'due_soon'`, event `task_due_soon`.
7. Return counts per kind.

Posting an update or moving a due date starts a new period (new `period_key`); reassigning reminds the new owner. **Overdue is computed at read time, never stored**: dashboards and reports compute it from `settings`, so changing a setting changes every list immediately and the next run uses the new value. The "overdue flags" task 5.2 mentions are the `reminder_log` rows: whether this period has been reminded and escalated. The dashboard marks an item **Escalated** when an escalation row exists for its current period. "Repeatedly overdue" = more than one distinct `period_key` with a reminder for the same task.

**Task 5.2 as built** (migration `20261030000022_reminders.sql`). `public.run_reminders(p_now timestamptz default now())` returns `{today, reminders, escalations, due_soon}` (counts of newly sent rows). It is granted to `service_role` only, as is its helper `private.send_reminder`, which inserts the `reminder_log` row and, only when that row is new, calls `private.notify` with the dedupe key `reminder:<kind>:<subject type>:<id>:<period_key>`. Initiative `period_key` is `last_update_at` as UTC ISO text. A `due_soon` row stores `overdue_since = due_date + 1`. Initiatives with no lead still escalate (escalation does not depend on reminder recipients). Recipients are filtered by `members.status = 'active'`, and escalation holders (and `private.committee_leaders`) by `private.position_is_current(assigned_at, ended_at, at)`, the same definition as `private.current_position_assignments` and `member_position_details.is_current` (task 6.R; before it they used `ended_at is null`). `POST /api/jobs/reminders` (`src/app/api/jobs/reminders/route.ts`, shared bearer check in `src/server/jobs/auth.ts`) calls it through `runDailyReminders` (`src/server/jobs/reminders.ts`), then delivers the queued emails at once. The pg_cron + pg_net schedule is the documented snippet in `docs/scheduled-jobs.md` (applied by a person on the hosted project, never locally). Tests: `supabase/tests/43-reminders.test.sql` (fixed clock) and `e2e/reminders.spec.ts`.

**Notifications** (task 5.1) are created only inside the database by `private.notify(recipient, event, title, body, url, subject_type, subject_id)` (security definer), never by the app, so every route (forms, kanban, quick update, API) notifies the same way. The actor is never notified about their own action.

| Event                       | Created by                                | Recipients                                                                  | Email          |
| --------------------------- | ----------------------------------------- | --------------------------------------------------------------------------- | -------------- |
| `initiative_assigned`       | trigger on `initiative_owners` insert     | The member owner; for a committee owner, its current chairs and vice chairs | per preference |
| `task_assigned`             | trigger on `tasks` insert or owner change | The new owner                                                               | per preference |
| `update_requested`          | trigger on `update_requests` insert       | Member leads, and leads of lead committees                                  | per preference |
| `initiative_status_changed` | trigger on `initiatives.status_id` change | Member leads and supporters                                                 | per preference |
| `task_due_soon`             | `run_reminders`                           | Owner                                                                       | per preference |
| `task_overdue`              | `run_reminders`                           | Owner                                                                       | always (D6)    |
| `initiative_update_overdue` | `run_reminders`                           | Leads                                                                       | always (D6)    |
| `escalated`                 | `run_reminders`                           | Holders of escalation positions (D6)                                        | always (D6)    |

**Task 5.1 as built** (migration `20261030000021_notifications.sql`). `private.notify(recipient, event, title, body, url, subject_type, subject_id, actor, dedupe)` is the one creator and returns the new id (null when skipped: recipient is the actor, is not an active member, or the dedupe key exists). `run_reminders` (5.2) calls it with its own keys. The immediate-event triggers notify only when a member is behind the change (`private.current_member_id()` is not null), so seeds, imports and service-role maintenance notify nobody. Helpers: `private.committee_leaders(committee)` (current `committee_lead`-tier holders) and `private.initiative_leads(initiative)` (member leads plus the leaders of lead committees). Member-facing: the bell in the shell (`NotificationBell`, newest 20, mark read, mark all read, opens the record) and **Email notifications** on `/account` (`EmailPreferences`, one checkbox per preference event; D6 events are not configurable). Delivery: `POST /api/jobs/email` (public to the session proxy, bearer `CRON_SECRET`, timing-safe compare) runs `deliverPendingEmails` in `src/server/jobs/email.ts`, which calls `claim_pending_emails` / `record_email_result` (granted to `service_role` only). A failed send is recorded as `failed` and not retried. The pg_cron schedule that calls the route is set up with the other jobs in `docs/LAUNCH.md`.

`email_status` is `pending` when the email should go (preference on, which is the default, or a D6 reminder/escalation), else `skipped`. Delivery (`src/server/jobs/email.ts`): `claim_pending_emails(limit)` locks a batch (`for update skip locked`), the app renders the event's React Email template with the logo from settings and a link to `APP_URL + url`, sends through Resend (console when `RESEND_API_KEY` is unset locally), and records `sent` or `failed` with the error.

**Task 6.R delivery safety** (migration `20261031000029_email_delivery_safety.sql`). `claim_pending_emails` marks the pending rows of members who are no longer `active` as `skipped` instead of handing them out. After the provider accepts a message the job calls `mark_email_sent(id)` (sets `email_sent_at`), then `record_email_result`; each write is retried three times and logged on failure. A row with `email_sent_at` is never claimed again, and the next claim finishes it (`sent`, `emailed_at = email_sent_at`), so a lost final write cannot cause a second send. The run reports `recordFailed` for a send that could be stored by neither write. Tests: `src/server/jobs/email.test.ts`, `supabase/tests/50-review-fixes-phase6.test.sql`.

---

## 10. Search

`public.search(p_query text, p_types text[] default null, p_limit int default 8)` (task 4.2, migration `20261030000020_global_search.sql`) returns `(record_type, id, ref, title, subtitle, url, rank, status_kind, status_label, is_exact)`. It is `security invoker`, so results are exactly what the caller may see; `anon` cannot execute it. `record_type` is one of `initiative`, `communication`, `decision`, `department`, `contact`, `member`, `committee`, `document`. At most `p_limit` (1-25) rows per type, strongest first; text shorter than two characters returns nothing.

- **ID jump.** An exact ref (`ini-42`, `INI42`, `com 0108`, `INI-00042`; normalized by `private.normalize_ref`, the SQL twin of `parseRecordRef`) returns that record first with `is_exact` and `rank` 10. Archived contacts and departments still open this way.
- **Text.** Names and titles match by prefix, word prefix, substring (`ilike`, trigram-indexed) and `pg_trgm` word similarity, so typos still match: 0.5 for members, committees, departments and contacts ("Dinning" finds Dining Services), 0.6 for initiative, communication, decision and document titles. Descriptions, summaries and subject areas match through `websearch_to_tsquery('english')` on each table's `search_vector`. Rank is the best of `private.name_rank` (1.0 starts with, 0.9 a word starts with, 0.7 contains, else similarity) and `0.6 * ts_rank_cd`. Every table already had the trigram and `search_vector` GIN indexes (0.x), so 4.2 adds none.
- **Who is listed.** Active members only (not invited or deactivated). Archived committees, departments, contacts and documents are left out of text matches. A document is listed only through the first record it is attached to that has a page (`url` is that page, `subtitle` "Link on INI-0042"); an unattached private upload is never listed, to anyone, because RLS hides it from all but its uploader and Leadership and it has no page to open.
- **Notebook entries are never searched** (not indexed, not joined): no query can surface a personal entry, and shared entries are read in the notebook.
- **Palette.** `/api/search?q=&limit=` (route handler, under the member's session, validated with Zod) calls `searchAll` (`src/server/queries/search.ts`). `CommandPalette` (`src/components/search/command-palette.tsx`) is a Radix dialog around an ARIA combobox/listbox (the input keeps focus and sets `aria-activedescendant`; groups are `role=group`; the list carries `data-results-for` with the text it answers). `⌘K`/`Ctrl+K` opens it from the shell. Empty text shows Recent and Actions; typed text shows "Go to record", matching Actions (`matchActions` over `QUICK_ACTIONS`, only those the tier may use; choosing one opens its sheet through `QuickActions`' `launch` prop, pre-linked to the record on screen), result groups with `RecordRef` and `StatusBadge` (initiatives), and matching tabs under "Go to". Pure grouping and recents logic is in `src/lib/search.ts`.
- **Recent items** are per member and per browser (`localStorage` key `sga.recent.<member id>`, newest first, eight kept): record pages (initiatives, communications, contacts, departments, decisions) are remembered a moment after they render, and palette choices are added.

---

## 11. Documents and storage

- Upload flow (3.10): the action generates the document ID; the browser uploads to `documents/<id>/<file name>` with the user's session; the action inserts the `documents` row and the `record_links` row to the record. Size is checked against `settings.max_upload_mb` in Zod and the action; the bucket's 50 MB cap and MIME list are the hard limits.
- Reads use short-lived signed URLs created under the user's session; the storage policy (`can_read_document`) makes a file follow the record it is attached to.
- Links are `documents` rows with `kind = 'link'`.
- Built in 3.10: `DocumentsPanel` (`src/components/documents`) on the initiative, communication, contact, department and decision pages; actions `prepareDocumentUpload`, `attachUploadedFile`, `attachLink`, `setDocumentArchived` in `src/server/actions/documents.ts`. The action reads the stored size and type back from Storage rather than trusting the browser, and removes the file if the row or link fails. It also re-checks that stored size against `settings.max_upload_mb` and the stored type against the allow-list (`storedFileProblem`), deleting the unattached object when either is broken, so the bucket's 50 MB cap is never the effective limit. Documents are archived, never deleted; once attached, only Leadership deletes or replaces the file (5.6). Contact and department pages (3.R) page their communication history: 200 at a time, `?history=<n>` and a "Show more" link, with "Showing N of M" in the heading; open commitments, open questions and associated initiatives are computed over every communication, not the shown page. `listTasks` takes either `{ ownerId }` or `{ all: true }`; RLS alone is not an owner filter. Decisions live at `/decisions`, `/decisions/[ref]`, `/decisions/new` and `/decisions/[ref]/edit`.
- PDFs preview in the browser's viewer; images inline.

## 12. Calendar feed

- The calendar (5.4) shows task and follow-up deadlines, initiative target dates (initiatives the member leads or supports) and logged meetings (channel kind `meeting`, where the member was responsible or a participant). Own items for everyone; Leadership may view any member's or all (`view_all_calendars`, checked in the query function).
- ICS (D10): `reset_calendar_token()` stores a new SHA-256 hash and returns the raw token once; the link is `APP_URL/api/calendar/<token>`. The route calls `public.calendar_feed(p_token)` (security definer, granted to `anon`), which resolves an active member by hash, records `last_accessed_at`, and returns only that member's own items. No service role is involved.
- Built in 5.4: `/calendar` has Month, Week, Agenda and Lists tabs (`src/components/calendar`; phones open on Agenda). `listCalendarItems` (`src/server/queries/calendar.ts`) merges tasks, open initiatives' target dates and meetings for `{ memberId }` or `{ all: true }`; the page honors `?member=<id|all>` only for `view_all_calendars`, otherwise it shows the caller's own items. The feed carries the same three kinds (tasks from 60 days back, meetings from the last 60 days) through `src/lib/ics.ts` (escaping, 75-octet folding, all-day `VALUE=DATE` events, meetings as UTC with a one-hour length). `/api/calendar` is a public prefix in `src/proxy.ts`; the token is the credential, and an unknown or reset token is a 404. Only the hash is stored, so the link is shown once, when created or reset.

## 13. Exports and the transition package

- CSV for every table and report, PDF summaries with the logo from settings, and the initiative handoff PDF are built under the user's session from the same query and metric functions, so RLS bounds every row.
- The end-of-term ZIP (Leadership) uses an explicit allow-list of tables in `src/server/exports/term.ts` plus attached documents. **`notebook_entries` is never exported**, personal or shared, by anyone.
- The 7.3 re-import test (see "Task 7.3 as built") loads the CSVs into a blank local database as `postgres` with `session_replication_role = replica`, so triggers keep the exported refs and timestamps.

**Task 7.3 as built** (Exports and the transition package; migration `20261031000031_term_export_gate.sql`; `src/server/exports/`, `src/app/api/export/`, `src/components/exports/export-link.tsx`, `scripts/import-term-export.mjs`, `docs/exports.md`). Every export is a route handler under `/api/export/` reading with the signed-in member's session (no service role, storage downloads included); `src/proxy.ts` keeps `/api/export` non-public. **CSV** (`csv.ts`: quoting, BOM, CRLF, formula protection by a leading apostrophe on text cells starting `= + - @ tab CR`): `lists.ts` rebuilds a list page's rows from the page's own URL parameters and query functions (initiatives, communications, contacts, departments, decisions, My Work follow-ups; ISO dates), and `report-data.ts` describes a report once (`ReportDoc`: sections of headers and rows, American dates) for the Organization, Senator, Committee and custom reports (custom: the same `runReport` call as the builder, from `saved=<id>` or `definition=<json>`); the CSV flattens it and the PDF prints it. The buttons are plain `<a download>` links (`ExportLink`). **PDF** (`pdf.tsx`, `@react-pdf/renderer`, Letter, Helvetica, text sanitised to Latin-1): the logo from `settings.logo_path` (branding bucket, PNG or JPEG) or the "SGA LOGO" placeholder; `initiative-data.ts` gathers the initiative PDF (details, description, outcome, lessons learned, handoff notes, blockers, progress updates, communications, decisions, follow-ups, the full changelog from the 3.7 wording). **Term ZIP** (`term.ts`, streamed with fflate): `TERM_TABLES` is the allow-list in dependency order, each with omitted columns (generated ones, the sign-in link), plus `data/custom_field_values.csv`, `documents/<id>/<file>` and `manifest.json`; `public.term_export_gate()` (security invoker, needs `administer`) is called first and its `42501` becomes a 403. **Re-import**: `scripts/import-term-export.mjs` (psql inside the local container, no network); members return as "invited". Proofs: `csv.test.ts`; `term-export.integration.test.ts` (exports as a fresh Leadership member, compares each table with the source and the manifest, re-imports into a scratch database that it creates from the migrations plus the production seed and drops, round-trips a formula cell and the ref sequence, proves no personal or shared note text is in any file, and that a Senator is refused by the gate); `notebook-privacy.test.ts` (extended); `53-term-export-gate.test.sql`; `e2e/exports.spec.ts` (row counts equal the visible list for a Viewer and Leadership, report CSV and PDF, initiative PDF text, custom report export, 403 for non-Leadership, signed-out redirect, 375 px).

## 14. Screenshot and PDF autofill

- Shown only when `settings.autofill_enabled` is true and `ANTHROPIC_API_KEY` is set (D11).
- Monthly limit: `settings.autofill_monthly_limit` when set, capped by `AUTOFILL_MONTHLY_LIMIT` (default 1,000). Usage this month (local time) comes from `public.autofill_usage()` (security definer, count only), because members can't read each other's rows.
- Each call writes one `autofill_calls` row (model, tokens, success). Files are sent to the Claude API and not stored. The form is filled for the person to check; nothing saves until they submit.

### Meeting minutes processing (task 12.1)

Minutes processing shares autofill's switch, key and monthly limit: it is available when `settings.autofill_enabled` is true and `ANTHROPIC_API_KEY` is set, and `public.autofill_gate()` counts every row of `autofill_calls` this month, whatever its `feature`, against the one limit. Code is in `src/server/minutes/`.

- **Input.** Pasted text, a PDF (sent as a `document` block), a Word `.docx` (text read from `word/document.xml` with fflate; deleted tracked changes left out; nothing in the file is executed) or a plain-text file. Older `.doc` files are refused with a message. Limits: 20 MB per file, 200,000 characters of text.
- **Model.** `MINUTES_MODEL`, default `claude-sonnet-5-5` (`src/lib/minutes.ts`). One non-streaming request, structured output (`output_config.format` with a JSON schema), `effort: medium`. The response is validated again with Zod; unknown keys are dropped, more than 50 items is refused.
- **Minutes are data.** The instructions are in the system prompt only. The minutes appear in the user turn inside a `<minutes>` block with any `<minutes>` or `</minutes>` tag in the text neutralized, so the file cannot end the quote. Because the output is a schema-bound list of proposals that a person reviews one by one, a file that tries to redirect the model can at worst produce odd suggestions, never a different kind of output and never a record. Tested with a mocked model that obeys the injection (`src/server/minutes/minutes.test.ts`).
- **Order.** Switch, key, input checks and limit; read the text; call the service; log the call (every call that reaches the service is logged, successful or not, with `feature = 'minutes'` and the model); map names to members and committees (an owner or committee is matched only when unambiguous; a deadline before the meeting is dropped); save through `create_minutes` in one transaction. Any failure before the save leaves no minutes, document or suggestion row, and the Server Action (`processMinutes`) removes the uploaded Storage object. A failed save after a successful call is reported as such; the call still counts toward the limit.
- **Privacy.** Minutes are sent to the Anthropic API when processed: the pasted text, or the PDF or Word file's content, goes in the request. The upload screen says so (task 12.2); the Settings notice comes with task 12.3. Stored minutes follow the access rule in section 5.3, and a minutes file is readable only by those who read its minutes, even if linked to an initiative.
- **Review and accept (task 12.2).** `/minutes/new` (also the +New action "Upload minutes", letter T, and the committee page's Minutes tab) takes the committee, meeting date and a file or pasted text; a file goes to Storage from the browser exactly as a document does, then `processMinutes` reads it. `/minutes/[id]` lists the suggestions: accept, edit and reject per item, and "Accept selected" behind a confirmation. Accepting calls `acceptMinutesSuggestions`, which checks each item with the schema its normal form uses (`createTaskSchema`; `initiativeSchema` in create mode) and saves it through `accept_minutes_suggestion`. An item missing something (a task with no owner or date) is not created: it stays pending, opens for editing and shows the reasons, while the other selected items still go through. A task's details end with "From the <committee> minutes of <date>." and an initiative's notes carry the same line; an initiative is led by the matched member, else by the committee, with the committee as supporter, and starts in the default open status in the committee's category (else Other). The initiative's changelog gets its usual "created the initiative" row; tasks have no changelog. Rejecting is final. Duplicates are found when the review page loads (`similar_open_records`) and only warn. Records are linked to their minutes through the suggestion's `created_task_id` / `created_initiative_id`, never through `record_links`, so a minutes file is never reachable from a record page; the Minutes tab of the committee (committee members and Leadership) lists each minutes with the records it made. Tasks have no committee column: they are tied to the committee through that tab and the source line.
- **Removing minutes (task 15.1).** Leadership (`edit_any_record`) sees "Remove minutes" on `/minutes/[id]`; its confirmation lists what goes (the minutes, every suggestion, pending or decided, and the uploaded file) and says that tasks and initiatives already made stay. `removeMinutes` calls `remove_minutes`, then removes the stored object through the Storage API (if that step fails the minutes are already gone and the result says the file could not be deleted). Records made from accepted suggestions keep their "From the <committee> minutes of <date>." line as plain text, because they never referenced the minutes row. Removed minutes drop out of search, the Minutes tab, My Work counts and the end-of-term export, since all of them read the tables. The audit row (`audit_log`, `entity_type = 'minutes'`, readable with `administer`) keeps the title, committee, meeting date, source, suggestion counts and who removed it.
- **End-to-end tests.** Playwright never calls the service: with `MINUTES_FAKE_EXTRACTION=1` in a local environment (`APP_ENV=local`; set by `playwright.config.ts`) `createMinutesClient()` returns `src/server/minutes/fake.ts`, which turns `TASK:` / `INITIATIVE:` lines of the pasted text into the service's response shape, so everything after the service boundary runs for real. It is inert anywhere else.
- **Not built here.** The separate minutes switch and usage line, search, exports and My Work counts (12.3). Live accuracy against SGA's real minutes is untested and left to SGA after launch.

---

## 15. The five guiding questions as SQL

Each query runs against the schema as designed and under RLS returns what the caller may see. `private.app_today()` and `private.local_date()` are the time-zone helpers from section 3.1.

### What is SGA working on?

```sql
-- Open initiatives by category and status, with their leads and how fresh they are.
select
  i.ref,
  i.title,
  s.label as status,
  cat.label as category,
  coalesce(string_agg(distinct coalesce(m.display_name, c.name), ', '), '(no lead)') as leads,
  i.target_date,
  private.app_today() - private.local_date(i.last_update_at) as days_since_update
from public.initiatives i
join public.initiative_statuses s on s.id = i.status_id
join public.categories cat on cat.id = i.category_id
left join public.initiative_owners o on o.initiative_id = i.id and o.role = 'lead'
left join public.members m on m.id = o.member_id
left join public.committees c on c.id = o.committee_id
where s.kind not in ('done', 'discontinued')
group by i.id, s.label, s.sort_order, cat.label
order by cat.label, s.sort_order, i.target_date;
```

### Who is responsible for each thing?

```sql
-- Everyone and every committee accountable for open initiatives, and every open task's owner.
select 'initiative' as record_type, i.ref, i.title, o.role::text as responsibility,
       coalesce(m.display_name, c.name) as responsible, i.target_date as due
from public.initiatives i
join public.initiative_statuses s on s.id = i.status_id
join public.initiative_owners o on o.initiative_id = i.id
left join public.members m on m.id = o.member_id
left join public.committees c on c.id = o.committee_id
where s.kind not in ('done', 'discontinued')
union all
select 'task', t.ref, t.title, 'owner', m.display_name, t.due_date
from public.tasks t
join public.members m on m.id = t.owner_id
where t.status = 'open'
order by responsible, due;
```

### What has SGA communicated to the university, and what happened afterward?

```sql
-- Every communication with its department, contact, latest response, open commitments and initiatives.
select
  com.ref,
  private.local_date(com.occurred_at) as occurred_on,
  d.name as department,
  k.full_name as contact,
  m.display_name as responsible,
  com.subject,
  st.label as status,
  r.summary as latest_response,
  r.received_at as responded_at,
  (select count(*) from public.communication_commitments cc
    where cc.communication_id = com.id and cc.status = 'open') as open_commitments,
  (select string_agg(i.ref, ', ' order by i.ref)
     from public.record_links_both l
     join public.initiatives i on i.id = l.linked_id
    where l.record_type = 'communication' and l.record_id = com.id
      and l.linked_type = 'initiative') as initiatives,
  com.outcome
from public.communications com
join public.contacts k on k.id = com.contact_id
left join public.departments d on d.id = com.department_id
join public.members m on m.id = com.responsible_member_id
join public.communication_statuses st on st.id = com.status_id
left join lateral (
  select cr.summary, cr.received_at
  from public.communication_responses cr
  where cr.communication_id = com.id
  order by cr.received_at desc
  limit 1
) r on true
order by com.occurred_at desc;
```

### Is the SGA making progress and where are things getting stuck?

```sql
-- 1. Progress this term: initiatives active in the current term, by status kind.
select s.kind, count(*) as initiatives
from public.initiatives i
join public.initiative_statuses s on s.id = i.status_id
join public.terms t on private.app_today() between t.starts_on and t.ends_on
where private.local_date(i.created_at) <= t.ends_on
  and (i.closed_at is null or private.local_date(i.closed_at) >= t.starts_on)
group by s.kind
order by s.kind;

-- 2. Where things are stuck: every open initiative with its reasons.
select
  i.ref,
  i.title,
  s.kind,
  private.local_date(i.last_update_at) + cfg.overdue_update_days <= private.app_today() as update_overdue,
  (select count(*) from public.blockers b
    where b.initiative_id = i.id and b.resolved_at is null) as open_blockers,
  exists (select 1 from public.blockers b
           where b.initiative_id = i.id and b.resolved_at is null
             and b.needs_leadership_attention) as needs_leadership,
  (select count(*) from public.tasks t
    where t.initiative_id = i.id and t.status = 'open'
      and t.due_date < private.app_today()) as overdue_tasks,
  not exists (select 1 from public.initiative_owners o
               left join public.members m on m.id = o.member_id
               where o.initiative_id = i.id and o.role = 'lead'
                 and (o.committee_id is not null or m.status = 'active')) as unowned
from public.initiatives i
join public.initiative_statuses s on s.id = i.status_id
cross join public.settings cfg
where s.kind not in ('done', 'discontinued')
order by needs_leadership desc, s.kind = 'attention' desc, update_overdue desc, overdue_tasks desc;
```

### What has SGA actually accomplished and where can the next administration pick up from where we left off.

```sql
-- Accomplished this term (with outcomes and lessons), then everything still open (with handoff notes).
select 'accomplished' as section, i.ref, i.title, s.label as status, o.label as outcome,
       i.outcome_explanation as detail, i.lessons_learned as notes,
       private.local_date(i.closed_at) as closed_on
from public.initiatives i
join public.initiative_statuses s on s.id = i.status_id
left join public.outcomes o on o.id = i.outcome_id
join public.terms t on private.app_today() between t.starts_on and t.ends_on
where s.kind in ('done', 'discontinued')
  and private.local_date(i.closed_at) between t.starts_on and t.ends_on
union all
select 'pick up', i.ref, i.title, s.label, null, i.progress_summary, i.handoff_notes, null
from public.initiatives i
join public.initiative_statuses s on s.id = i.status_id
where s.kind not in ('done', 'discontinued')
order by section, closed_on desc nulls last, ref;
```

---

## 16. Decisions D1 to D14

| Decision | Summary                                                                                             | Where it lands                                                                                                                                              |
| -------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1       | Positions are data; several per member; access is the union of tiers                                | `positions`, `member_positions` (committee, class year), `member_position_details`; section 5.1 seeded positions; union in 5.1/5.4; tier changes apply live |
| D2       | Senators and Leadership create initiatives                                                          | `create_initiative` capability (5.2); `initiatives` insert rule (5.3)                                                                                       |
| D3       | All five Leadership positions are administrators; no admin flag                                     | `administer` is a Leadership-tier capability (5.2); Settings rows in 5.3                                                                                    |
| D4       | Senator report in My Work; committee report for Committee Leads; Reports tab Leadership-only        | `own_senator_report`, `committee_report_*`, `reports_tab` (5.2); report definitions (8)                                                                     |
| D5       | Invite only, magic link, 14-day expiry, resend                                                      | `invitations`, `members.status`, `settings.invitation_expiry_days`; section 4                                                                               |
| D6       | 14-day overdue updates, one reminder, escalation after 3 days to Exec VP and POTS, all configurable | `settings` (overdue, delay), `escalation_recipient_positions`, `reminder_log`, `initiatives.last_update_at`; sections 8 and 9                               |
| D7       | "Delete" abandons own initiative with a reason; nothing hard-deleted                                | Abandon rule (5.2 note 4, `SG008`), `abandon_initiative` RPC (6.4), outcome rule (`SG001`), no delete grants on records                                     |
| D8       | Logo placeholder until uploaded; Heritage and Spirit Blue                                           | `settings.logo_path`, public `branding` bucket (5.6), `public_branding()` (5.7); colors live in `src/styles/tokens.css`                                     |
| D9       | Shared SGA account owns Vercel, Supabase, Resend                                                    | Hosting (1); scheduler secrets in the shared project's Vault (9); bootstrap by a person (4)                                                                 |
| D10      | Email notifications and a private ICS link; no two-way sync                                         | `notifications`, `notification_preferences`, email delivery (9); `calendar_feeds`, `calendar_feed()` (12)                                                   |
| D11      | Autofill built but off; API key and monthly cap                                                     | `settings.autofill_enabled`, `settings.autofill_monthly_limit`, `autofill_calls`; section 14                                                                |
| D12      | Next actions on contacts and departments are visible to everyone who can view the record            | `tasks.contact_id` and `tasks.department_id`, `tasks_select_visible` (5.2 note 2, 5.3)                                                                      |
| D13      | Abandoning cancels open next actions; blockers on closed initiatives stop counting                  | `initiatives_cancel_tasks` trigger (5.2 note 8), `blockers_open` metric (8), report field `open_blockers`                                                   |
| D14      | Initiatives page offers and opens on "All initiatives" for everyone                                 | `src/lib/initiative-views.ts` scopes (5.2 note 8)                                                                                                           |
