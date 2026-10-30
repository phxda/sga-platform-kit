-- =====================================================================================
-- SGA Platform: schema design (task 1.1)
--
-- The full schema as SQL. It is NOT applied by task 1.1. Task 1.2 turns it into ordered
-- migrations in supabase/migrations; ARCHITECTURE.md explains every table and rule.
--
-- What is here: extensions, schemas, enums, tables, constraints, indexes, sequences,
-- integrity triggers (readable IDs, the outcome rule, closure rules, audit log, bookkeeping
-- columns), shared views, RLS enablement, table and column grants, storage buckets.
--
-- What is NOT here, and which task adds it:
--   1.3  RLS policies, capability helpers (private.has_capability and friends), storage
--        policies, the abandon guard trigger, RPCs such as abandon_initiative.
--   1.4  invitation RPCs and the sign-in check.
--   3.1  custom field value validation against custom_field_defs.
--   4.2  the search function.
--   5.1  notification triggers and email delivery.
--   5.2  the reminder job and its pg_cron schedule.
--   5.3  resolving update requests when an update is posted.
--   5.4  the calendar feed function.
--   6.1  metric views and functions.
--
-- Conventions (see ARCHITECTURE.md, "Data model conventions"):
--   * uuid primary keys; readable refs (INI-0042) on six record types, from sequences.
--   * Actor columns (created_by, author_id, ...) default to private.current_member_id() and
--     are left out of the column grants, so a client can never write them.
--   * System-maintained columns (ref, closed_at, last_update_at, ...) are changed only by
--     triggers. Column-level INSERT/UPDATE grants enforce this.
--   * Nothing is hard-deleted from the UI (D7). Records are archived or closed instead.
--   * Custom SQLSTATEs SG001..SG009 carry domain errors to the app (src/lib/db-errors.ts).
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- 0. Extensions and schemas
-- -------------------------------------------------------------------------------------

create extension if not exists pg_trgm with schema extensions;
-- pgcrypto (digest for token hashes) ships enabled on Supabase in the extensions schema.
-- pg_cron and pg_net are enabled by task 5.2 when the job is scheduled.

-- Helpers that RLS policies and triggers call. Not exposed through the Data API
-- (config.toml exposes only public and graphql_public).
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;


-- -------------------------------------------------------------------------------------
-- 1. Enums (fixed sets that code depends on; configurable lists are tables, section 4)
-- -------------------------------------------------------------------------------------

-- D1: tiers, least to most access. Capabilities per tier live in src/lib/permissions.ts,
-- mirrored by SQL in task 1.3.
create type public.tier as enum ('viewer', 'executive', 'senator', 'committee_lead', 'leadership');
-- D1: position groups.
create type public.position_group as enum ('executive', 'senate_internal', 'senate_external', 'advisor');
create type public.committee_kind as enum ('standing', 'executive');
-- Marks the chair and vice chair positions so committee pages can label them.
create type public.committee_role as enum ('chair', 'vice_chair');
create type public.member_status as enum ('invited', 'active', 'deactivated');
-- Every configurable initiative status maps to exactly one kind. Metrics count by kind.
create type public.status_kind as enum ('proposed', 'planned', 'active', 'attention', 'paused', 'done', 'discontinued');
create type public.owner_role as enum ('lead', 'supporter');
create type public.task_status as enum ('open', 'done', 'cancelled');
create type public.channel_kind as enum ('email', 'meeting', 'call', 'other');
create type public.comm_status_kind as enum ('awaiting_response', 'responded', 'follow_up', 'closed');
create type public.commitment_party as enum ('sga', 'external');
create type public.commitment_status as enum ('open', 'fulfilled', 'dropped');
create type public.department_kind as enum ('department', 'office', 'student_organization', 'external_organization', 'other');
-- Record types that can be linked to each other (task 3.4).
create type public.record_type as enum ('initiative', 'communication', 'decision', 'document', 'contact', 'department');
create type public.document_kind as enum ('file', 'link');
create type public.notebook_visibility as enum ('personal', 'shared');
create type public.notification_event as enum (
  'initiative_assigned', 'task_assigned', 'update_requested', 'task_due_soon', 'task_overdue',
  'initiative_update_overdue', 'initiative_status_changed', 'escalated'
);
create type public.email_status as enum ('pending', 'sent', 'skipped', 'failed');
create type public.reminder_kind as enum ('due_soon', 'reminder', 'escalation');
create type public.reminder_subject as enum ('initiative', 'task');
create type public.custom_field_entity as enum ('initiative', 'communication', 'contact', 'department');
create type public.custom_field_type as enum (
  'short_text', 'long_text', 'number', 'date', 'single_select', 'multi_select', 'member', 'checkbox', 'url'
);
create type public.audit_action as enum ('insert', 'update', 'delete');


-- -------------------------------------------------------------------------------------
-- 2. Pure helper functions
-- -------------------------------------------------------------------------------------

-- INI + 42 -> 'INI-0042'. Never truncates: 12345 -> 'INI-12345'.
create function private.format_ref(p_prefix text, p_number bigint)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select p_prefix || '-' || lpad(p_number::text, greatest(4, length(p_number::text)), '0')
$$;

-- array_to_string is only STABLE; generated tsvector columns need an IMMUTABLE wrapper.
create function private.text_array_to_string(p_values text[])
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select coalesce(array_to_string(p_values, ' '), '')
$$;


-- -------------------------------------------------------------------------------------
-- 3. People, committees, positions, invitations (D1, D3, D5)
-- -------------------------------------------------------------------------------------

-- The seven standing committees plus Executive (one row of kind 'executive').
create table public.committees (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  kind public.committee_kind not null default 'standing',
  description text,
  sort_order integer not null default 0,
  is_archived boolean not null default false,
  search_vector tsvector generated always as (to_tsvector('simple'::regconfig, name)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index committees_one_executive on public.committees (kind) where kind = 'executive';
create index committees_name_trgm on public.committees using gin (name extensions.gin_trgm_ops);

-- Legislative sessions. The term containing today is the default reporting period.
create table public.terms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 1 and 60),
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint terms_dates_ordered check (ends_on > starts_on),
  constraint terms_no_overlap exclude using gist (daterange(starts_on, ends_on, '[]') with &&)
);

-- Everyone who has been invited to the platform. Rows are never deleted, so authorship
-- survives turnover. user_id links the Supabase Auth account once the invitation is accepted.
create table public.members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  email text not null unique check (email = lower(btrim(email)) and email like '_%@_%'),
  full_name text check (full_name is null or length(btrim(full_name)) between 1 and 120),
  preferred_name text check (preferred_name is null or length(btrim(preferred_name)) between 1 and 120),
  display_name text not null generated always as (
    coalesce(nullif(btrim(preferred_name), ''), nullif(btrim(full_name), ''), split_part(email, '@', 1))
  ) stored,
  status public.member_status not null default 'invited',
  profile_confirmed_at timestamptz,
  activated_at timestamptz,
  deactivated_at timestamptz,
  deactivated_by uuid references public.members (id),
  search_vector tsvector generated always as (
    to_tsvector('simple'::regconfig, coalesce(full_name, '') || ' ' || coalesce(preferred_name, '') || ' ' || email)
  ) stored,
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id),
  updated_at timestamptz not null default now(),
  constraint members_active_has_account check (status <> 'active' or user_id is not null),
  constraint members_deactivated_dated check (status <> 'deactivated' or deactivated_at is not null)
);
create index members_status on public.members (status);
create index members_display_name_trgm on public.members using gin (display_name extensions.gin_trgm_ops);
create index members_search on public.members using gin (search_vector);

-- The signed-in, active member, or null (anonymous, invited-but-not-accepted, deactivated,
-- service role, seeds). Every RLS helper builds on this, so deactivation cuts access at once.
create function private.current_member_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select m.id
  from public.members m
  where m.user_id = (select auth.uid())
    and m.status = 'active'
$$;

alter table public.members alter column created_by set default private.current_member_id();

-- Positions are data (D1). Admins add positions and change the tier a position grants.
create table public.positions (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 1 and 120),
  position_group public.position_group not null,
  tier public.tier not null,
  -- Chosen per assignment: committee for chairs and vice chairs, class year for class senators.
  requires_committee boolean not null default false,
  requires_class_year boolean not null default false,
  -- Fixed affiliation for the position, e.g. Executive for Treasurer. Null for most.
  committee_id uuid references public.committees (id),
  committee_role public.committee_role,
  description text,
  sort_order integer not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members (id),
  constraint positions_one_committee_source check (not (requires_committee and committee_id is not null)),
  constraint positions_role_needs_committee check (committee_role is null or requires_committee)
);
create index positions_tier on public.positions (tier);

-- A member holding a position. Current = assigned_at <= now() and (ended_at null or in the future).
-- Effective access is the union over a member's current positions (D1).
create table public.member_positions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  position_id uuid not null references public.positions (id),
  committee_id uuid references public.committees (id),
  class_year smallint check (class_year between 2000 and 2100),
  term_id uuid references public.terms (id),
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  assigned_by uuid references public.members (id) default private.current_member_id(),
  created_at timestamptz not null default now(),
  constraint member_positions_dates_ordered check (ended_at is null or ended_at >= assigned_at)
);
create index member_positions_member on public.member_positions (member_id);
create index member_positions_position on public.member_positions (position_id);
create index member_positions_committee on public.member_positions (committee_id) where committee_id is not null;
create unique index member_positions_one_open on public.member_positions (
  member_id, position_id,
  coalesce(committee_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(class_year, 0)
) where ended_at is null;

-- Committee roster for members who sit on a committee without a chair/vice chair position.
create table public.committee_memberships (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references public.committees (id),
  member_id uuid not null references public.members (id),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  added_by uuid references public.members (id) default private.current_member_id(),
  created_at timestamptz not null default now(),
  constraint committee_memberships_dates_ordered check (left_at is null or left_at >= joined_at)
);
create index committee_memberships_member on public.committee_memberships (member_id);
create unique index committee_memberships_one_open on public.committee_memberships (committee_id, member_id) where left_at is null;

-- D5: invite only. The emailed link carries a random token; only its SHA-256 hash is stored.
-- Status is derived: accepted, revoked, expired (expires_at < now()) or pending.
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  email text not null check (email = lower(btrim(email))),
  token_hash text not null unique,
  expires_at timestamptz not null,
  invited_by uuid references public.members (id) default private.current_member_id(),
  last_sent_at timestamptz not null default now(),
  send_count integer not null default 1 check (send_count >= 1),
  accepted_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references public.members (id),
  created_at timestamptz not null default now(),
  constraint invitations_single_outcome check (accepted_at is null or revoked_at is null)
);
create index invitations_member on public.invitations (member_id);
create index invitations_email on public.invitations (email);
create unique index invitations_one_open_per_member on public.invitations (member_id)
  where accepted_at is null and revoked_at is null;


-- -------------------------------------------------------------------------------------
-- 4. Configuration: settings and editable lists (D6, D8, D11; task 3.1 manages the lists)
-- -------------------------------------------------------------------------------------

-- One row (id = true). Every value is editable in Settings with no deploy.
create table public.settings (
  id boolean primary key default true check (id),
  time_zone text not null default 'America/New_York',
  -- D6
  overdue_update_days integer not null default 14 check (overdue_update_days between 1 and 365),
  escalation_delay_days integer not null default 3 check (escalation_delay_days between 0 and 90),
  -- Architecture default for the "follow-up due soon" notification (task 5.1).
  due_soon_days integer not null default 1 check (due_soon_days between 0 and 30),
  -- D5
  invitation_expiry_days integer not null default 14 check (invitation_expiry_days between 1 and 90),
  -- D8: path inside the public 'branding' bucket; null shows the "SGA LOGO" placeholder.
  logo_path text,
  -- D11: off until an administrator turns it on. Null limit = use AUTOFILL_MONTHLY_LIMIT.
  autofill_enabled boolean not null default false,
  autofill_monthly_limit integer check (autofill_monthly_limit is null or autofill_monthly_limit > 0),
  -- Task 3.10: per-file upload limit, capped by the documents bucket limit (50 MB).
  max_upload_mb integer not null default 25 check (max_upload_mb between 1 and 50),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members (id)
);

-- D6: positions whose holders receive escalations (seeded: Vice President, POTS).
create table public.escalation_recipient_positions (
  position_id uuid primary key references public.positions (id) on delete cascade,
  added_at timestamptz not null default now(),
  added_by uuid references public.members (id) default private.current_member_id()
);

create function private.app_time_zone()
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select s.time_zone from public.settings s where s.id), 'America/New_York')
$$;

-- Calendar date in SGA's time zone. All "overdue", "today" and period logic uses this.
create function private.local_date(p_at timestamptz)
returns date
language sql stable
set search_path = ''
as $$
  select (p_at at time zone private.app_time_zone())::date
$$;

create function private.app_today(p_now timestamptz default now())
returns date
language sql stable
set search_path = ''
as $$
  select private.local_date(p_now)
$$;

-- Initiative statuses. Labels are free; kind is what metrics count.
create table public.initiative_statuses (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(btrim(label)) between 1 and 60),
  kind public.status_kind not null,
  description text,
  sort_order integer not null default 0,
  is_default boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint initiative_statuses_default_is_open check (not (is_default and kind in ('done', 'discontinued')))
);
create unique index initiative_statuses_label on public.initiative_statuses (lower(label));
create unique index initiative_statuses_one_default on public.initiative_statuses (is_default) where is_default;

-- Final outcomes (Successful, Partially successful, Not successful, Useful outcome despite discontinuing).
create table public.outcomes (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(btrim(label)) between 1 and 80),
  description text,
  sort_order integer not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index outcomes_label on public.outcomes (lower(label));

-- Category or area: one per standing committee plus "Other" (committee_id null).
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(btrim(label)) between 1 and 120),
  committee_id uuid unique references public.committees (id),
  description text,
  sort_order integer not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index categories_label on public.categories (lower(label));

create table public.communication_channels (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(btrim(label)) between 1 and 60),
  kind public.channel_kind not null,
  sort_order integer not null default 0,
  is_default boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index communication_channels_label on public.communication_channels (lower(label));
create unique index communication_channels_one_default on public.communication_channels (is_default) where is_default;

create table public.communication_statuses (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(btrim(label)) between 1 and 60),
  kind public.comm_status_kind not null,
  sort_order integer not null default 0,
  is_default boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint communication_statuses_default_is_open check (not (is_default and kind = 'closed'))
);
create unique index communication_statuses_label on public.communication_statuses (lower(label));
create unique index communication_statuses_one_default on public.communication_statuses (is_default) where is_default;

-- Custom fields. Values live in each entity's custom_fields jsonb, keyed by `key`.
create table public.custom_field_defs (
  id uuid primary key default gen_random_uuid(),
  entity public.custom_field_entity not null,
  key text not null check (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  label text not null check (length(btrim(label)) between 1 and 80),
  field_type public.custom_field_type not null,
  -- For single_select / multi_select: [{"value": "fall", "label": "Fall"}, ...]
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  required boolean not null default false,
  help_text text,
  sort_order integer not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  updated_at timestamptz not null default now(),
  constraint custom_field_defs_entity_key unique (entity, key),
  constraint custom_field_defs_options_only_for_selects check (
    field_type in ('single_select', 'multi_select') or options = '[]'::jsonb
  )
);


-- -------------------------------------------------------------------------------------
-- 5. Readable ID sequences (never reused; gaps are fine)
-- -------------------------------------------------------------------------------------

create sequence public.initiative_ref_seq;
create sequence public.communication_ref_seq;
create sequence public.decision_ref_seq;
create sequence public.contact_ref_seq;
create sequence public.department_ref_seq;
create sequence public.task_ref_seq;


-- -------------------------------------------------------------------------------------
-- 6. Initiatives
-- -------------------------------------------------------------------------------------

create table public.initiatives (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,                                          -- INI-0042 (trigger)
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null check (length(btrim(description)) >= 1), -- description and intended objectives
  originating_member_id uuid not null references public.members (id) default private.current_member_id(),
  category_id uuid not null references public.categories (id),
  status_id uuid not null references public.initiative_statuses (id),
  progress_summary text,
  start_date date,
  target_date date not null,
  outcome_id uuid references public.outcomes (id),
  outcome_explanation text,
  lessons_learned text,
  handoff_notes text,
  notes text,
  custom_fields jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  -- System-maintained (no client grants; triggers fill them, seeds and imports may supply them):
  status_changed_at timestamptz not null,   -- insert: created_at
  closed_at timestamptz,                    -- set on entering a done/discontinued kind
  last_update_at timestamptz not null,      -- latest progress update; insert: created_at
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, ref), 'A')
    || setweight(to_tsvector('english'::regconfig, title), 'A')
    || setweight(to_tsvector('english'::regconfig, description), 'B')
    || setweight(to_tsvector('english'::regconfig, coalesce(progress_summary, '')), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members (id)
);
create index initiatives_status on public.initiatives (status_id);
create index initiatives_category on public.initiatives (category_id);
create index initiatives_originator on public.initiatives (originating_member_id);
create index initiatives_target_date on public.initiatives (target_date);
create index initiatives_created_at on public.initiatives (created_at);
create index initiatives_closed_at on public.initiatives (closed_at) where closed_at is not null;
create index initiatives_last_update_open on public.initiatives (last_update_at) where closed_at is null;
create index initiatives_custom_fields on public.initiatives using gin (custom_fields jsonb_path_ops);
create index initiatives_search on public.initiatives using gin (search_vector);
create index initiatives_title_trgm on public.initiatives using gin (title extensions.gin_trgm_ops);

-- Lead and supporting owners. Each row is a member or a committee (including Executive).
create table public.initiative_owners (
  id uuid primary key default gen_random_uuid(),
  initiative_id uuid not null references public.initiatives (id) on delete cascade,
  role public.owner_role not null,
  member_id uuid references public.members (id),
  committee_id uuid references public.committees (id),
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  constraint initiative_owners_member_or_committee check (num_nonnulls(member_id, committee_id) = 1),
  constraint initiative_owners_member_once unique (initiative_id, member_id),
  constraint initiative_owners_committee_once unique (initiative_id, committee_id)
);
create index initiative_owners_member on public.initiative_owners (member_id) where member_id is not null;
create index initiative_owners_committee on public.initiative_owners (committee_id) where committee_id is not null;

create table public.progress_updates (
  id uuid primary key default gen_random_uuid(),
  initiative_id uuid not null references public.initiatives (id) on delete cascade,
  author_id uuid references public.members (id) default private.current_member_id(),
  body text not null check (length(btrim(body)) >= 1),
  -- The status chosen in the composer, if the update changed it.
  status_id uuid references public.initiative_statuses (id),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index progress_updates_initiative on public.progress_updates (initiative_id, created_at desc);
create index progress_updates_author on public.progress_updates (author_id, created_at desc);

create table public.blockers (
  id uuid primary key default gen_random_uuid(),
  initiative_id uuid not null references public.initiatives (id) on delete cascade,
  description text not null check (length(btrim(description)) >= 1),
  support_needed text,
  needs_leadership_attention boolean not null default false,
  raised_by uuid references public.members (id) default private.current_member_id(),
  raised_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.members (id),     -- stamped by trigger
  resolution_note text,
  updated_at timestamptz not null default now()
);
create index blockers_open on public.blockers (initiative_id) where resolved_at is null;
create index blockers_open_flagged on public.blockers (initiative_id) where resolved_at is null and needs_leadership_attention;

-- Task 5.3: a Committee Lead (own committee) or Leadership asks the lead(s) for an update.
-- Resolved by the next progress update on the initiative.
create table public.update_requests (
  id uuid primary key default gen_random_uuid(),
  initiative_id uuid not null references public.initiatives (id) on delete cascade,
  requested_by uuid references public.members (id) default private.current_member_id(),
  message text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by_update_id uuid references public.progress_updates (id)
);
create index update_requests_pending on public.update_requests (initiative_id) where resolved_at is null;
create unique index update_requests_one_pending_per_requester on public.update_requests (initiative_id, requested_by)
  where resolved_at is null;


-- -------------------------------------------------------------------------------------
-- 7. Contacts and departments directory
-- -------------------------------------------------------------------------------------

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,                                          -- DEP-0012 (trigger)
  name text not null check (length(btrim(name)) between 1 and 160),
  kind public.department_kind not null default 'department',
  parent_id uuid references public.departments (id),
  description text,
  website text check (website is null or website ~* '^https?://'),
  email text,
  phone text,
  location text,
  subject_areas text[] not null default '{}',
  notes text,
  custom_fields jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  is_archived boolean not null default false,
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, ref || ' ' || name), 'A')
    || setweight(to_tsvector('english'::regconfig, coalesce(description, '')), 'B')
    || setweight(to_tsvector('english'::regconfig, private.text_array_to_string(subject_areas)), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members (id),
  constraint departments_not_own_parent check (parent_id is null or parent_id <> id)
);
create unique index departments_name on public.departments (lower(name));
create index departments_parent on public.departments (parent_id) where parent_id is not null;
create index departments_subject_areas on public.departments using gin (subject_areas);
create index departments_search on public.departments using gin (search_vector);
create index departments_name_trgm on public.departments using gin (name extensions.gin_trgm_ops);

-- Non-SGA individuals: administrators, staff, student organization officers, outside stakeholders.
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,                                          -- CON-0031 (trigger)
  full_name text not null check (length(btrim(full_name)) between 1 and 160),
  title text,
  department_id uuid references public.departments (id),
  email text check (email is null or email like '_%@_%'),
  phone text,
  office_location text,
  other_contact_info text,
  subject_areas text[] not null default '{}',
  notes text,
  custom_fields jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  is_archived boolean not null default false,
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, ref || ' ' || full_name), 'A')
    || setweight(to_tsvector('english'::regconfig, coalesce(title, '')), 'B')
    || setweight(to_tsvector('english'::regconfig, private.text_array_to_string(subject_areas)), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members (id)
);
create index contacts_department on public.contacts (department_id);
create unique index contacts_email on public.contacts (lower(email)) where email is not null;
create index contacts_subject_areas on public.contacts using gin (subject_areas);
create index contacts_search on public.contacts using gin (search_vector);
create index contacts_name_trgm on public.contacts using gin (full_name extensions.gin_trgm_ops);

-- Who owns an institutional relationship, e.g. a Student Services departmental liaison.
-- On a department or on a single contact; a contact inherits its department's owners.
create table public.relationship_owners (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  department_id uuid references public.departments (id),
  contact_id uuid references public.contacts (id),
  role_label text not null default 'Relationship owner' check (length(btrim(role_label)) between 1 and 80),
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  assigned_by uuid references public.members (id) default private.current_member_id(),
  created_at timestamptz not null default now(),
  constraint relationship_owners_one_target check (num_nonnulls(department_id, contact_id) = 1),
  constraint relationship_owners_dates_ordered check (ended_at is null or ended_at >= assigned_at)
);
create index relationship_owners_member on public.relationship_owners (member_id);
create index relationship_owners_department on public.relationship_owners (department_id) where department_id is not null;
create index relationship_owners_contact on public.relationship_owners (contact_id) where contact_id is not null;
create unique index relationship_owners_one_open on public.relationship_owners (
  member_id,
  coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(contact_id, '00000000-0000-0000-0000-000000000000'::uuid),
  lower(role_label)
) where ended_at is null;


-- -------------------------------------------------------------------------------------
-- 8. Communications
-- -------------------------------------------------------------------------------------

create table public.communications (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,                                          -- COM-0108 (trigger)
  occurred_at timestamptz not null default now(),
  responsible_member_id uuid not null references public.members (id) default private.current_member_id(),
  contact_id uuid not null references public.contacts (id),         -- non-SGA individual
  department_id uuid references public.departments (id),            -- defaults from the contact
  channel_id uuid not null references public.communication_channels (id),
  subject text not null check (length(btrim(subject)) between 1 and 200),
  summary text not null check (length(btrim(summary)) >= 1),
  status_id uuid not null references public.communication_statuses (id),
  questions_raised text,
  source_url text check (source_url is null or source_url ~* '^https?://'),
  -- Required on entering a closed kind:
  outcome text,
  closure_notes text,
  -- System-maintained:
  closed_at timestamptz,
  custom_fields jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, ref), 'A')
    || setweight(to_tsvector('english'::regconfig, subject), 'A')
    || setweight(to_tsvector('english'::regconfig, summary), 'B')
    || setweight(to_tsvector('english'::regconfig, coalesce(questions_raised, '')), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members (id)
);
create index communications_occurred_at on public.communications (occurred_at desc);
create index communications_responsible on public.communications (responsible_member_id, occurred_at desc);
create index communications_contact on public.communications (contact_id, occurred_at desc);
create index communications_department on public.communications (department_id, occurred_at desc);
create index communications_status on public.communications (status_id);
create index communications_channel on public.communications (channel_id);
create index communications_custom_fields on public.communications using gin (custom_fields jsonb_path_ops);
create index communications_search on public.communications using gin (search_vector);
create index communications_subject_trgm on public.communications using gin (subject extensions.gin_trgm_ops);
create index communications_summary_trgm on public.communications using gin (summary extensions.gin_trgm_ops);

-- SGA members involved (besides the responsible member).
create table public.communication_participants (
  communication_id uuid not null references public.communications (id) on delete cascade,
  member_id uuid not null references public.members (id),
  added_at timestamptz not null default now(),
  added_by uuid references public.members (id) default private.current_member_id(),
  primary key (communication_id, member_id)
);
create index communication_participants_member on public.communication_participants (member_id);

-- Responses received: who, what, when. The latest feeds "Before you reach out".
create table public.communication_responses (
  id uuid primary key default gen_random_uuid(),
  communication_id uuid not null references public.communications (id) on delete cascade,
  received_at timestamptz not null default now(),
  responder_contact_id uuid references public.contacts (id),
  responder_name text,                    -- when the responder isn't in the directory
  summary text not null check (length(btrim(summary)) >= 1),
  recorded_by uuid references public.members (id) default private.current_member_id(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index communication_responses_communication on public.communication_responses (communication_id, received_at desc);

-- Commitments made by either party.
create table public.communication_commitments (
  id uuid primary key default gen_random_uuid(),
  communication_id uuid not null references public.communications (id) on delete cascade,
  party public.commitment_party not null,
  description text not null check (length(btrim(description)) >= 1),
  due_date date,
  status public.commitment_status not null default 'open',
  resolved_at timestamptz,                -- stamped by trigger when status leaves 'open'
  resolved_by uuid references public.members (id),
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  updated_at timestamptz not null default now()
);
create index communication_commitments_communication on public.communication_commitments (communication_id);
create index communication_commitments_open on public.communication_commitments (communication_id) where status = 'open';


-- -------------------------------------------------------------------------------------
-- 9. Tasks (next actions and follow-ups: one table)
-- -------------------------------------------------------------------------------------

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,                                          -- TSK-0250 (trigger)
  title text not null check (length(btrim(title)) between 1 and 200),
  details text,
  owner_id uuid not null references public.members (id),
  due_date date not null,
  status public.task_status not null default 'open',
  initiative_id uuid references public.initiatives (id),
  communication_id uuid references public.communications (id),
  -- System-maintained: when the task left 'open' (done or cancelled) and who closed it.
  closed_at timestamptz,
  closed_by uuid references public.members (id),
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members (id),
  constraint tasks_closed_matches_status check ((status = 'open') = (closed_at is null))
);
create index tasks_owner_open on public.tasks (owner_id, due_date) where status = 'open';
create index tasks_owner on public.tasks (owner_id, status);
create index tasks_due_open on public.tasks (due_date) where status = 'open';
create index tasks_initiative on public.tasks (initiative_id) where initiative_id is not null;
create index tasks_communication on public.tasks (communication_id) where communication_id is not null;
create index tasks_closed_at on public.tasks (closed_at) where closed_at is not null;


-- -------------------------------------------------------------------------------------
-- 10. Decisions, documents, record links
-- -------------------------------------------------------------------------------------

create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,                                          -- DEC-0007 (trigger)
  title text not null check (length(btrim(title)) between 1 and 200),
  decided_on date not null default current_date,
  decided_by text not null check (length(btrim(decided_by)) between 1 and 200), -- e.g. "Senate vote, 18-3"
  description text,
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, ref), 'A')
    || setweight(to_tsvector('english'::regconfig, title), 'A')
    || setweight(to_tsvector('english'::regconfig, coalesce(description, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members (id)
);
create index decisions_decided_on on public.decisions (decided_on desc);
create index decisions_search on public.decisions using gin (search_vector);
create index decisions_title_trgm on public.decisions using gin (title extensions.gin_trgm_ops);

-- An uploaded file (Storage bucket 'documents', path '<document id>/<file name>') or a pasted link.
-- Attached to records through record_links.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  kind public.document_kind not null,
  storage_path text unique,
  url text check (url is null or url ~* '^https?://'),
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  uploaded_by uuid references public.members (id) default private.current_member_id(),
  is_archived boolean not null default false,
  search_vector tsvector generated always as (to_tsvector('english'::regconfig, title)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_file_or_link check (
    (kind = 'file' and storage_path is not null and url is null)
    or (kind = 'link' and url is not null and storage_path is null)
  ),
  constraint documents_path_in_own_folder check (storage_path is null or storage_path like id::text || '/%')
);
create index documents_uploaded_by on public.documents (uploaded_by);
create index documents_search on public.documents using gin (search_vector);
create index documents_title_trgm on public.documents using gin (title extensions.gin_trgm_ops);

-- Undirected link between two records, stored once in canonical order (a < b).
create table public.record_links (
  id uuid primary key default gen_random_uuid(),
  a_type public.record_type not null,
  a_id uuid not null,
  b_type public.record_type not null,
  b_id uuid not null,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  constraint record_links_canonical check ((a_type, a_id) < (b_type, b_id)),
  constraint record_links_unique unique (a_type, a_id, b_type, b_id)
);
create index record_links_b on public.record_links (b_type, b_id);


-- -------------------------------------------------------------------------------------
-- 11. Personal workspace, notifications, reminders, reports, autofill
-- -------------------------------------------------------------------------------------

-- Personal entries are owner-only by every route. Shared entries are also readable by Leadership.
create table public.notebook_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.members (id) default private.current_member_id(),
  visibility public.notebook_visibility not null default 'personal',
  title text check (title is null or length(title) <= 200),
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notebook_entries_owner on public.notebook_entries (owner_id, visibility, updated_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.members (id),
  event public.notification_event not null,
  title text not null,
  body text,
  url text not null check (url like '/%'),            -- app-relative link to the record
  subject_type text,                                  -- 'initiative', 'task', 'communication', ...
  subject_id uuid,
  actor_id uuid references public.members (id),       -- null for the scheduled job
  created_at timestamptz not null default now(),
  read_at timestamptz,
  email_status public.email_status not null default 'skipped',
  emailed_at timestamptz,
  email_error text
);
create index notifications_recipient on public.notifications (recipient_id, created_at desc);
create index notifications_unread on public.notifications (recipient_id) where read_at is null;
create index notifications_email_pending on public.notifications (created_at) where email_status = 'pending';

-- Absent row = the event's default (email on).
create table public.notification_preferences (
  member_id uuid not null references public.members (id) default private.current_member_id(),
  event public.notification_event not null,
  email_enabled boolean not null,
  updated_at timestamptz not null default now(),
  primary key (member_id, event)
);

-- D10: private ICS subscription link. Only the hash of the token is stored.
create table public.calendar_feeds (
  member_id uuid primary key references public.members (id),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_accessed_at timestamptz
);

-- One row per reminder or escalation sent. The unique key makes the job idempotent: an
-- overdue period is identified by period_key (task: due date; initiative: last_update_at).
create table public.reminder_log (
  id uuid primary key default gen_random_uuid(),
  kind public.reminder_kind not null,
  subject_type public.reminder_subject not null,
  subject_id uuid not null,
  period_key text not null,
  overdue_since date not null,
  recipient_id uuid not null references public.members (id),
  notification_id uuid references public.notifications (id),
  created_at timestamptz not null default now(),
  constraint reminder_log_once unique (kind, subject_type, subject_id, period_key, recipient_id)
);
create index reminder_log_subject on public.reminder_log (subject_type, subject_id);
create index reminder_log_recipient on public.reminder_log (recipient_id, created_at desc);

-- Custom report definitions (task 7.2). `definition` is a whitelisted JSON shape validated
-- by Zod and compiled to SQL on the server; never SQL from the browser.
create table public.saved_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.members (id) default private.current_member_id(),
  name text not null check (length(btrim(name)) between 1 and 120),
  description text,
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saved_reports_owner on public.saved_reports (owner_id);

-- D11: one row per autofill call, for the monthly cap and the Settings usage display.
create table public.autofill_calls (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references public.members (id) default private.current_member_id(),
  model text not null,
  file_type text,
  input_tokens integer check (input_tokens is null or input_tokens >= 0),
  output_tokens integer check (output_tokens is null or output_tokens >= 0),
  succeeded boolean not null,
  error_code text,
  created_at timestamptz not null default now()
);
create index autofill_calls_created_at on public.autofill_calls (created_at);


-- -------------------------------------------------------------------------------------
-- 12. Audit log (initiative changelog, communication history, access changes)
-- -------------------------------------------------------------------------------------

create table public.audit_log (
  id bigint generated always as identity primary key,
  entity_type text not null check (entity_type in ('initiative', 'communication', 'member', 'position')),
  entity_id uuid not null,         -- the record whose history this belongs to
  table_name text not null,        -- the table that changed (initiatives, initiative_owners, ...)
  row_id uuid not null,
  action public.audit_action not null,
  field text,                      -- null for insert/delete; 'custom_fields.<key>' for custom fields
  old_value jsonb,
  new_value jsonb,
  old_display text,                -- labels resolved at write time ("Planned")
  new_display text,
  actor_id uuid references public.members (id), -- null = system
  occurred_at timestamptz not null default now()
);
create index audit_log_entity on public.audit_log (entity_type, entity_id, occurred_at desc);
create index audit_log_actor on public.audit_log (actor_id, occurred_at desc);


-- -------------------------------------------------------------------------------------
-- 13. Integrity triggers
-- -------------------------------------------------------------------------------------

-- updated_at (and updated_by when the table has it: pass 'with_actor').
create function private.stamp_updated()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_nargs > 0 and tg_argv[0] = 'with_actor' then
    new.updated_by := private.current_member_id();
  end if;
  return new;
end
$$;

create trigger committees_stamp before update on public.committees for each row execute function private.stamp_updated();
create trigger terms_stamp before update on public.terms for each row execute function private.stamp_updated();
create trigger members_stamp before update on public.members for each row execute function private.stamp_updated();
create trigger positions_stamp before update on public.positions for each row execute function private.stamp_updated('with_actor');
create trigger settings_stamp before update on public.settings for each row execute function private.stamp_updated('with_actor');
create trigger initiative_statuses_stamp before update on public.initiative_statuses for each row execute function private.stamp_updated();
create trigger outcomes_stamp before update on public.outcomes for each row execute function private.stamp_updated();
create trigger categories_stamp before update on public.categories for each row execute function private.stamp_updated();
create trigger communication_channels_stamp before update on public.communication_channels for each row execute function private.stamp_updated();
create trigger communication_statuses_stamp before update on public.communication_statuses for each row execute function private.stamp_updated();
create trigger custom_field_defs_stamp before update on public.custom_field_defs for each row execute function private.stamp_updated();
create trigger initiatives_stamp before update on public.initiatives for each row execute function private.stamp_updated('with_actor');
create trigger blockers_stamp before update on public.blockers for each row execute function private.stamp_updated();
create trigger departments_stamp before update on public.departments for each row execute function private.stamp_updated('with_actor');
create trigger contacts_stamp before update on public.contacts for each row execute function private.stamp_updated('with_actor');
create trigger communications_stamp before update on public.communications for each row execute function private.stamp_updated('with_actor');
create trigger communication_responses_stamp before update on public.communication_responses for each row execute function private.stamp_updated();
create trigger communication_commitments_stamp before update on public.communication_commitments for each row execute function private.stamp_updated();
create trigger tasks_stamp before update on public.tasks for each row execute function private.stamp_updated('with_actor');
create trigger decisions_stamp before update on public.decisions for each row execute function private.stamp_updated('with_actor');
create trigger documents_stamp before update on public.documents for each row execute function private.stamp_updated();
create trigger notebook_entries_stamp before update on public.notebook_entries for each row execute function private.stamp_updated();
create trigger notification_preferences_stamp before update on public.notification_preferences for each row execute function private.stamp_updated();
create trigger saved_reports_stamp before update on public.saved_reports for each row execute function private.stamp_updated();

-- Readable IDs. Insert: always assigned from the sequence (client values are ignored).
-- Update: a ref can never change.
create function private.assign_ref()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.ref := private.format_ref(tg_argv[0], nextval(tg_argv[1]::regclass));
  elsif new.ref is distinct from old.ref then
    raise exception 'Record IDs cannot be changed (% stays %)', tg_table_name, old.ref
      using errcode = 'SG007';
  end if;
  return new;
end
$$;

create trigger initiatives_ref before insert or update of ref on public.initiatives
  for each row execute function private.assign_ref('INI', 'public.initiative_ref_seq');
create trigger communications_ref before insert or update of ref on public.communications
  for each row execute function private.assign_ref('COM', 'public.communication_ref_seq');
create trigger decisions_ref before insert or update of ref on public.decisions
  for each row execute function private.assign_ref('DEC', 'public.decision_ref_seq');
create trigger contacts_ref before insert or update of ref on public.contacts
  for each row execute function private.assign_ref('CON', 'public.contact_ref_seq');
create trigger departments_ref before insert or update of ref on public.departments
  for each row execute function private.assign_ref('DEP', 'public.department_ref_seq');
create trigger tasks_ref before insert or update of ref on public.tasks
  for each row execute function private.assign_ref('TSK', 'public.task_ref_seq');

-- The outcome rule (brief, "Status and outcome are separate"): an initiative in a done or
-- discontinued kind must have an outcome and an explanation. Applies to every route: forms,
-- kanban drag, quick update, abandon, API. Also keeps status_changed_at and closed_at.
create function private.initiative_status_rules()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind public.status_kind;
  v_old_kind public.status_kind;
begin
  select s.kind into v_kind from public.initiative_statuses s where s.id = new.status_id;

  if v_kind in ('done', 'discontinued')
     and (new.outcome_id is null or coalesce(btrim(new.outcome_explanation), '') = '') then
    raise exception 'An outcome and an explanation are required to close an initiative'
      using errcode = 'SG001', hint = 'outcome_required';
  end if;

  -- Clients can't write these columns (no grants), so a supplied value comes from a seed or import.
  if tg_op = 'INSERT' then
    new.status_changed_at := coalesce(new.status_changed_at, new.created_at);
    new.last_update_at := coalesce(new.last_update_at, new.created_at);
    new.closed_at := case when v_kind in ('done', 'discontinued') then coalesce(new.closed_at, new.status_changed_at) end;
  else
    if new.status_id is distinct from old.status_id then
      select s.kind into v_old_kind from public.initiative_statuses s where s.id = old.status_id;
      new.status_changed_at := now();
      if v_kind in ('done', 'discontinued') then
        if v_old_kind not in ('done', 'discontinued') then
          new.closed_at := now();
        end if;
      else
        new.closed_at := null;
      end if;
    end if;
  end if;
  return new;
end
$$;

create trigger initiatives_status_rules before insert or update on public.initiatives
  for each row execute function private.initiative_status_rules();

-- A progress update moves the initiative's last_update_at (the overdue clock, D6).
-- Task 5.3 adds update-request resolution to this trigger's function or a sibling trigger.
create function private.progress_update_touch_initiative()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.initiatives
     set last_update_at = new.created_at
   where id = new.initiative_id
     and last_update_at < new.created_at;
  return null;
end
$$;

create trigger progress_updates_touch_initiative after insert on public.progress_updates
  for each row execute function private.progress_update_touch_initiative();

-- Statuses can't move between open and closed kinds while initiatives use them; reassign first
-- (task 8.1). Otherwise closed initiatives would appear without outcomes, or open ones closed.
create function private.lock_status_kind()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.kind is distinct from old.kind then
    if tg_table_name = 'initiative_statuses'
       and (old.kind::text in ('done', 'discontinued')) <> (new.kind::text in ('done', 'discontinued'))
       and exists (select 1 from public.initiatives i where i.status_id = new.id) then
      raise exception 'Move initiatives out of "%" before changing it between open and closed kinds', old.label
        using errcode = 'SG003';
    end if;
    if tg_table_name = 'communication_statuses'
       and (old.kind::text = 'closed') <> (new.kind::text = 'closed')
       and exists (select 1 from public.communications c where c.status_id = new.id) then
      raise exception 'Move communications out of "%" before changing it between open and closed', old.label
        using errcode = 'SG003';
    end if;
  end if;
  return new;
end
$$;

create trigger initiative_statuses_lock_kind before update of kind on public.initiative_statuses
  for each row execute function private.lock_status_kind();
create trigger communication_statuses_lock_kind before update of kind on public.communication_statuses
  for each row execute function private.lock_status_kind();

-- Communications: closing requires outcome and closure notes; department defaults from the
-- contact; closed_at is maintained.
create function private.communication_rules()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind public.comm_status_kind;
  v_old_kind public.comm_status_kind;
begin
  select s.kind into v_kind from public.communication_statuses s where s.id = new.status_id;

  if v_kind = 'closed'
     and (coalesce(btrim(new.outcome), '') = '' or coalesce(btrim(new.closure_notes), '') = '') then
    raise exception 'An outcome and closure notes are required to close a communication'
      using errcode = 'SG002', hint = 'closure_required';
  end if;

  if tg_op = 'INSERT' then
    if new.department_id is null then
      new.department_id := (select c.department_id from public.contacts c where c.id = new.contact_id);
    end if;
    new.closed_at := case when v_kind = 'closed' then coalesce(new.closed_at, new.created_at) end;
  else
    if new.status_id is distinct from old.status_id then
      select s.kind into v_old_kind from public.communication_statuses s where s.id = old.status_id;
      if v_kind = 'closed' and v_old_kind <> 'closed' then
        new.closed_at := now();
      elsif v_kind <> 'closed' then
        new.closed_at := null;
      end if;
    end if;
  end if;
  return new;
end
$$;

create trigger communications_rules before insert or update on public.communications
  for each row execute function private.communication_rules();

-- Tasks: closed_at / closed_by follow the status (done or cancelled = closed).
create function private.task_closure()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status = 'open' then
    new.closed_at := null;
    new.closed_by := null;
  elsif tg_op = 'INSERT' then
    new.closed_at := coalesce(new.closed_at, now());
    new.closed_by := coalesce(new.closed_by, private.current_member_id());
  elsif new.status is distinct from old.status then
    new.closed_at := now();
    new.closed_by := private.current_member_id();
  end if;
  return new;
end
$$;

create trigger tasks_closure before insert or update on public.tasks
  for each row execute function private.task_closure();

-- Blockers and commitments: who resolved it, stamped from the session.
create function private.stamp_resolution()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'communication_commitments' then
    if new.status = 'open' then
      new.resolved_at := null;
    elsif tg_op = 'INSERT' then
      new.resolved_at := coalesce(new.resolved_at, now());
    elsif old.status = 'open' then
      new.resolved_at := now();
    end if;
  end if;

  if new.resolved_at is null then
    new.resolved_by := null;
  elsif tg_op = 'INSERT' then
    new.resolved_by := coalesce(new.resolved_by, private.current_member_id());
  elsif old.resolved_at is null then
    new.resolved_by := private.current_member_id();
  end if;
  return new;
end
$$;

create trigger blockers_resolution before insert or update on public.blockers
  for each row execute function private.stamp_resolution();
create trigger communication_commitments_resolution before insert or update on public.communication_commitments
  for each row execute function private.stamp_resolution();

-- Position assignments carry the committee or class year the position asks for (D1, D5).
create function private.validate_member_position()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_position public.positions%rowtype;
begin
  select * into v_position from public.positions p where p.id = new.position_id;
  if v_position.requires_committee and new.committee_id is null then
    raise exception '% needs a committee', v_position.name using errcode = 'SG005';
  end if;
  if not v_position.requires_committee and new.committee_id is not null then
    raise exception '% is not assigned per committee', v_position.name using errcode = 'SG005';
  end if;
  if v_position.requires_class_year and new.class_year is null then
    raise exception '% needs a class year', v_position.name using errcode = 'SG005';
  end if;
  if not v_position.requires_class_year and new.class_year is not null then
    raise exception '% does not take a class year', v_position.name using errcode = 'SG005';
  end if;
  return new;
end
$$;

create trigger member_positions_validate before insert or update of position_id, committee_id, class_year
  on public.member_positions for each row execute function private.validate_member_position();

-- A position's committee / class-year requirement can't change once anyone has held it.
create function private.lock_position_scope()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (new.requires_committee is distinct from old.requires_committee
      or new.requires_class_year is distinct from old.requires_class_year)
     and exists (select 1 from public.member_positions mp where mp.position_id = new.id) then
    raise exception 'Create a new position instead: "%" already has assignments', old.name
      using errcode = 'SG005';
  end if;
  return new;
end
$$;

create trigger positions_lock_scope before update of requires_committee, requires_class_year
  on public.positions for each row execute function private.lock_position_scope();

-- Custom field key and type are fixed once created (values are keyed by `key`).
create function private.lock_custom_field_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.key is distinct from old.key or new.entity is distinct from old.entity
     or new.field_type is distinct from old.field_type then
    raise exception 'A custom field''s entity, key and type cannot change; archive it and add a new one'
      using errcode = 'SG007';
  end if;
  return new;
end
$$;

create trigger custom_field_defs_lock_identity before update of key, entity, field_type
  on public.custom_field_defs for each row execute function private.lock_custom_field_identity();

-- Record links: canonical order, no self links, both records must exist.
create function private.record_exists(p_type public.record_type, p_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case p_type
    when 'initiative' then exists (select 1 from public.initiatives where id = p_id)
    when 'communication' then exists (select 1 from public.communications where id = p_id)
    when 'decision' then exists (select 1 from public.decisions where id = p_id)
    when 'document' then exists (select 1 from public.documents where id = p_id)
    when 'contact' then exists (select 1 from public.contacts where id = p_id)
    when 'department' then exists (select 1 from public.departments where id = p_id)
  end
$$;

create function private.normalize_record_link()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_type public.record_type;
  v_id uuid;
begin
  if (new.a_type, new.a_id) = (new.b_type, new.b_id) then
    raise exception 'A record cannot be linked to itself' using errcode = 'SG006';
  end if;
  if (new.a_type, new.a_id) > (new.b_type, new.b_id) then
    v_type := new.a_type; v_id := new.a_id;
    new.a_type := new.b_type; new.a_id := new.b_id;
    new.b_type := v_type; new.b_id := v_id;
  end if;
  if not private.record_exists(new.a_type, new.a_id) or not private.record_exists(new.b_type, new.b_id) then
    raise exception 'Linked record not found' using errcode = 'SG006';
  end if;
  return new;
end
$$;

create trigger record_links_normalize before insert or update on public.record_links
  for each row execute function private.normalize_record_link();

-- If a linkable record is ever hard-deleted (service role only; the UI never does), drop its links.
create function private.delete_record_links()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.record_links
   where (a_type = tg_argv[0]::public.record_type and a_id = old.id)
      or (b_type = tg_argv[0]::public.record_type and b_id = old.id);
  return old;
end
$$;

create trigger initiatives_delete_links after delete on public.initiatives for each row execute function private.delete_record_links('initiative');
create trigger communications_delete_links after delete on public.communications for each row execute function private.delete_record_links('communication');
create trigger decisions_delete_links after delete on public.decisions for each row execute function private.delete_record_links('decision');
create trigger documents_delete_links after delete on public.documents for each row execute function private.delete_record_links('document');
create trigger contacts_delete_links after delete on public.contacts for each row execute function private.delete_record_links('contact');
create trigger departments_delete_links after delete on public.departments for each row execute function private.delete_record_links('department');

-- Audit log. One row per insert/delete; one row per changed field on update (custom fields
-- per key). Labels for foreign keys are resolved at write time so the changelog reads in
-- plain language and survives renames.
create function private.audit_display(p_table text, p_column text, p_row jsonb)
returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_row is null then
    return null;
  end if;

  if p_column is null then
    if p_table = 'initiative_owners' then
      return coalesce(
        (select m.display_name from public.members m where m.id = (p_row ->> 'member_id')::uuid),
        (select c.name from public.committees c where c.id = (p_row ->> 'committee_id')::uuid)
      ) || ' (' || (p_row ->> 'role') || ')';
    elsif p_table = 'member_positions' then
      return (select p.name from public.positions p where p.id = (p_row ->> 'position_id')::uuid);
    end if;
    return coalesce(p_row ->> 'ref', p_row ->> 'title', p_row ->> 'subject', p_row ->> 'name', p_row ->> 'display_name');
  end if;

  if p_column like 'custom_fields.%' then
    return left(p_row #>> array['custom_fields', substr(p_column, 15)], 500);
  end if;

  if p_row ->> p_column is null then
    return null;
  end if;

  if p_column in ('status_id', 'outcome_id', 'category_id', 'channel_id', 'contact_id', 'department_id',
                  'originating_member_id', 'responsible_member_id', 'member_id', 'committee_id', 'position_id') then
    v_id := (p_row ->> p_column)::uuid;
  end if;

  return case
    when p_column = 'status_id' and p_table = 'communications'
      then (select s.label from public.communication_statuses s where s.id = v_id)
    when p_column = 'status_id'
      then (select s.label from public.initiative_statuses s where s.id = v_id)
    when p_column = 'outcome_id' then (select o.label from public.outcomes o where o.id = v_id)
    when p_column = 'category_id' then (select c.label from public.categories c where c.id = v_id)
    when p_column = 'channel_id' then (select c.label from public.communication_channels c where c.id = v_id)
    when p_column = 'contact_id' then (select c.full_name from public.contacts c where c.id = v_id)
    when p_column = 'department_id' then (select d.name from public.departments d where d.id = v_id)
    when p_column in ('originating_member_id', 'responsible_member_id', 'member_id')
      then (select m.display_name from public.members m where m.id = v_id)
    when p_column = 'committee_id' then (select c.name from public.committees c where c.id = v_id)
    when p_column = 'position_id' then (select p.name from public.positions p where p.id = v_id)
    else left(p_row ->> p_column, 500)
  end;
end
$$;

-- tg_argv[0] = entity_type, tg_argv[1] = column holding the entity id ('id' or e.g. 'initiative_id').
create function private.audit_changes()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_ignore constant text[] := array[
    'updated_at', 'updated_by', 'search_vector', 'display_name',
    'last_update_at', 'status_changed_at', 'closed_at', 'closed_by'
  ];
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_key text;
  v_cf_key text;
  v_actor uuid := private.current_member_id();
  v_entity_id uuid;
  v_row_id uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;
  v_row := coalesce(v_new, v_old);
  v_entity_id := (v_row ->> tg_argv[1])::uuid;
  v_row_id := (v_row ->> 'id')::uuid;

  if tg_op = 'INSERT' then
    insert into public.audit_log (entity_type, entity_id, table_name, row_id, action, new_value, new_display, actor_id)
    values (tg_argv[0], v_entity_id, tg_table_name, v_row_id, 'insert', v_new - v_ignore,
            private.audit_display(tg_table_name, null, v_new), v_actor);
    return null;
  end if;

  if tg_op = 'DELETE' then
    insert into public.audit_log (entity_type, entity_id, table_name, row_id, action, old_value, old_display, actor_id)
    values (tg_argv[0], v_entity_id, tg_table_name, v_row_id, 'delete', v_old - v_ignore,
            private.audit_display(tg_table_name, null, v_old), v_actor);
    return null;
  end if;

  for v_key in select jsonb_object_keys(v_new) loop
    continue when v_key = any (v_ignore);

    if v_key = 'custom_fields' then
      for v_cf_key in
        select k from jsonb_object_keys(coalesce(v_old -> 'custom_fields', '{}'::jsonb)) k
        union
        select k from jsonb_object_keys(coalesce(v_new -> 'custom_fields', '{}'::jsonb)) k
      loop
        if (v_old -> 'custom_fields' -> v_cf_key) is distinct from (v_new -> 'custom_fields' -> v_cf_key) then
          insert into public.audit_log (entity_type, entity_id, table_name, row_id, action, field,
                                        old_value, new_value, old_display, new_display, actor_id)
          values (tg_argv[0], v_entity_id, tg_table_name, v_row_id, 'update', 'custom_fields.' || v_cf_key,
                  v_old -> 'custom_fields' -> v_cf_key, v_new -> 'custom_fields' -> v_cf_key,
                  private.audit_display(tg_table_name, 'custom_fields.' || v_cf_key, v_old),
                  private.audit_display(tg_table_name, 'custom_fields.' || v_cf_key, v_new), v_actor);
        end if;
      end loop;
      continue;
    end if;

    if (v_new -> v_key) is distinct from (v_old -> v_key) then
      insert into public.audit_log (entity_type, entity_id, table_name, row_id, action, field,
                                    old_value, new_value, old_display, new_display, actor_id)
      values (tg_argv[0], v_entity_id, tg_table_name, v_row_id, 'update', v_key,
              v_old -> v_key, v_new -> v_key,
              private.audit_display(tg_table_name, v_key, v_old),
              private.audit_display(tg_table_name, v_key, v_new), v_actor);
    end if;
  end loop;
  return null;
end
$$;

create trigger initiatives_audit after insert or update or delete on public.initiatives
  for each row execute function private.audit_changes('initiative', 'id');
create trigger initiative_owners_audit after insert or update or delete on public.initiative_owners
  for each row execute function private.audit_changes('initiative', 'initiative_id');
create trigger communications_audit after insert or update or delete on public.communications
  for each row execute function private.audit_changes('communication', 'id');
create trigger members_audit after update on public.members
  for each row execute function private.audit_changes('member', 'id');
create trigger member_positions_audit after insert or update or delete on public.member_positions
  for each row execute function private.audit_changes('member', 'member_id');
create trigger positions_audit after insert or update on public.positions
  for each row execute function private.audit_changes('position', 'id');


-- -------------------------------------------------------------------------------------
-- 14. Shared views (security_invoker: the caller's RLS applies to every underlying table)
-- -------------------------------------------------------------------------------------

-- Every position assignment with its display label ("Class of 2028 Senator",
-- "Committee Chair, Academic Affairs") and whether it is current.
create view public.member_position_details with (security_invoker = true) as
select
  mp.id,
  mp.member_id,
  mp.position_id,
  p.name as position_name,
  p.position_group,
  p.tier,
  p.committee_role,
  coalesce(mp.committee_id, p.committee_id) as committee_id,
  mp.class_year,
  mp.term_id,
  mp.assigned_at,
  mp.ended_at,
  (mp.assigned_at <= now() and (mp.ended_at is null or mp.ended_at > now())) as is_current,
  case
    when mp.class_year is not null then replace(p.name, 'YYYY', mp.class_year::text)
    when mp.committee_id is not null then p.name || ', ' || c.name
    else p.name
  end as label
from public.member_positions mp
join public.positions p on p.id = mp.position_id
left join public.committees c on c.id = mp.committee_id;

-- A member's committee affiliations over time: positions (chair, vice chair, Executive
-- positions) and roster memberships. Used by the committee filter and committee scopes.
create view public.member_affiliations with (security_invoker = true) as
select mp.member_id, coalesce(mp.committee_id, p.committee_id) as committee_id, 'position'::text as source,
       mp.id as source_id, mp.assigned_at as starts_at, mp.ended_at as ends_at
from public.member_positions mp
join public.positions p on p.id = mp.position_id
where coalesce(mp.committee_id, p.committee_id) is not null
union all
select cm.member_id, cm.committee_id, 'roster'::text, cm.id, cm.joined_at, cm.left_at
from public.committee_memberships cm;

-- The committees an initiative belongs to: its category's committee and any committee owner.
-- This one definition drives the committee filter, Committee Lead edit scope, request-update
-- scope and committee reports.
create view public.initiative_committees with (security_invoker = true) as
select i.id as initiative_id, cat.committee_id, 'category'::text as via
from public.initiatives i
join public.categories cat on cat.id = i.category_id
where cat.committee_id is not null
union all
select o.initiative_id, o.committee_id, o.role::text
from public.initiative_owners o
where o.committee_id is not null;

-- Links from both ends: "what is linked to record X" is one query.
create view public.record_links_both with (security_invoker = true) as
select l.id as link_id, l.a_type as record_type, l.a_id as record_id, l.b_type as linked_type, l.b_id as linked_id,
       l.note, l.created_by, l.created_at
from public.record_links l
union all
select l.id, l.b_type, l.b_id, l.a_type, l.a_id, l.note, l.created_by, l.created_at
from public.record_links l;

-- Last interaction and count per contact: the contact is the communication's individual or
-- is linked to it. Computed, so it is current the moment a communication is logged.
create view public.contact_activity with (security_invoker = true) as
select k.id as contact_id, max(x.occurred_at) as last_interaction_at, count(distinct x.communication_id) as communication_count
from public.contacts k
left join lateral (
  select c.id as communication_id, c.occurred_at from public.communications c where c.contact_id = k.id
  union
  select c.id, c.occurred_at
  from public.record_links_both l
  join public.communications c on c.id = l.linked_id
  where l.record_type = 'contact' and l.record_id = k.id and l.linked_type = 'communication'
) x on true
group by k.id;

create view public.department_activity with (security_invoker = true) as
select d.id as department_id, max(x.occurred_at) as last_interaction_at, count(distinct x.communication_id) as communication_count
from public.departments d
left join lateral (
  select c.id as communication_id, c.occurred_at from public.communications c where c.department_id = d.id
  union
  select c.id, c.occurred_at
  from public.record_links_both l
  join public.communications c on c.id = l.linked_id
  where l.record_type = 'department' and l.record_id = d.id and l.linked_type = 'communication'
) x on true
group by d.id;


-- -------------------------------------------------------------------------------------
-- 15. Row-Level Security: enabled on every table now; policies arrive in task 1.3.
--     Until then only the table owner and service_role can read or write.
-- -------------------------------------------------------------------------------------

alter table public.committees enable row level security;
alter table public.terms enable row level security;
alter table public.members enable row level security;
alter table public.positions enable row level security;
alter table public.member_positions enable row level security;
alter table public.committee_memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.settings enable row level security;
alter table public.escalation_recipient_positions enable row level security;
alter table public.initiative_statuses enable row level security;
alter table public.outcomes enable row level security;
alter table public.categories enable row level security;
alter table public.communication_channels enable row level security;
alter table public.communication_statuses enable row level security;
alter table public.custom_field_defs enable row level security;
alter table public.initiatives enable row level security;
alter table public.initiative_owners enable row level security;
alter table public.progress_updates enable row level security;
alter table public.blockers enable row level security;
alter table public.update_requests enable row level security;
alter table public.departments enable row level security;
alter table public.contacts enable row level security;
alter table public.relationship_owners enable row level security;
alter table public.communications enable row level security;
alter table public.communication_participants enable row level security;
alter table public.communication_responses enable row level security;
alter table public.communication_commitments enable row level security;
alter table public.tasks enable row level security;
alter table public.decisions enable row level security;
alter table public.documents enable row level security;
alter table public.record_links enable row level security;
alter table public.notebook_entries enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.calendar_feeds enable row level security;
alter table public.reminder_log enable row level security;
alter table public.saved_reports enable row level security;
alter table public.autofill_calls enable row level security;
alter table public.audit_log enable row level security;


-- -------------------------------------------------------------------------------------
-- 16. Grants. RLS decides which rows; grants decide which operations and columns.
--     Actor and system-maintained columns are left out of INSERT/UPDATE grants, so a
--     client can't spoof authorship or fake an update date. A new column needs a grant
--     in the same migration that adds it, or clients can't write it.
-- -------------------------------------------------------------------------------------

-- Anonymous visitors read nothing directly. Their only entry points are security definer
-- functions added later (sign-in check 1.4, public branding 1.4, calendar feed 5.4).
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
-- Future objects. PUBLIC's EXECUTE on functions is a global default, so it is revoked globally;
-- Supabase's per-schema defaults still grant authenticated and service_role.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema private grant execute on functions to authenticated, service_role;
-- New tables give authenticated SELECT only; every write grant is explicit, as below.
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from authenticated;

-- Signed-in users: read everything RLS allows; write only what is granted below.
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;

-- People and access (Leadership-only by RLS, except a member's own name).
grant insert (email, full_name, preferred_name) on public.members to authenticated;
grant update (full_name, preferred_name) on public.members to authenticated;
grant insert (name, position_group, tier, requires_committee, requires_class_year, committee_id, committee_role,
              description, sort_order, is_archived) on public.positions to authenticated;
grant update (name, position_group, tier, requires_committee, requires_class_year, committee_id, committee_role,
              description, sort_order, is_archived) on public.positions to authenticated;
grant insert (member_id, position_id, committee_id, class_year, term_id, assigned_at, ended_at)
  on public.member_positions to authenticated;
grant update (term_id, ended_at) on public.member_positions to authenticated;
grant insert (committee_id, member_id, joined_at) on public.committee_memberships to authenticated;
grant update (left_at) on public.committee_memberships to authenticated;
grant insert (member_id, email, token_hash, expires_at) on public.invitations to authenticated;
grant update (token_hash, expires_at, last_sent_at, send_count, revoked_at, revoked_by) on public.invitations to authenticated;
grant insert (name, slug, kind, description, sort_order, is_archived) on public.committees to authenticated;
grant update (name, slug, description, sort_order, is_archived) on public.committees to authenticated;
grant insert (name, starts_on, ends_on) on public.terms to authenticated;
grant update (name, starts_on, ends_on) on public.terms to authenticated;

-- Configuration (Leadership-only by RLS). Unused list entries may be deleted; FKs protect used ones.
grant update (time_zone, overdue_update_days, escalation_delay_days, due_soon_days, invitation_expiry_days,
              logo_path, autofill_enabled, autofill_monthly_limit, max_upload_mb) on public.settings to authenticated;
grant insert (position_id), delete on public.escalation_recipient_positions to authenticated;
grant insert (label, kind, description, sort_order, is_default, is_archived), delete on public.initiative_statuses to authenticated;
grant update (label, kind, description, sort_order, is_default, is_archived) on public.initiative_statuses to authenticated;
grant insert (label, description, sort_order, is_archived), delete on public.outcomes to authenticated;
grant update (label, description, sort_order, is_archived) on public.outcomes to authenticated;
grant insert (label, committee_id, description, sort_order, is_archived), delete on public.categories to authenticated;
grant update (label, committee_id, description, sort_order, is_archived) on public.categories to authenticated;
grant insert (label, kind, sort_order, is_default, is_archived), delete on public.communication_channels to authenticated;
grant update (label, kind, sort_order, is_default, is_archived) on public.communication_channels to authenticated;
grant insert (label, kind, sort_order, is_default, is_archived), delete on public.communication_statuses to authenticated;
grant update (label, kind, sort_order, is_default, is_archived) on public.communication_statuses to authenticated;
grant insert (entity, key, label, field_type, options, required, help_text, sort_order) on public.custom_field_defs to authenticated;
grant update (label, options, required, help_text, sort_order, is_archived) on public.custom_field_defs to authenticated;

-- Initiatives.
grant insert (title, description, originating_member_id, category_id, status_id, progress_summary, start_date,
              target_date, outcome_id, outcome_explanation, lessons_learned, handoff_notes, notes, custom_fields)
  on public.initiatives to authenticated;
grant update (title, description, originating_member_id, category_id, status_id, progress_summary, start_date,
              target_date, outcome_id, outcome_explanation, lessons_learned, handoff_notes, notes, custom_fields)
  on public.initiatives to authenticated;
grant insert (initiative_id, role, member_id, committee_id), delete on public.initiative_owners to authenticated;
grant update (role) on public.initiative_owners to authenticated;
grant insert (initiative_id, body, status_id) on public.progress_updates to authenticated;
grant update (body, edited_at) on public.progress_updates to authenticated;
grant insert (initiative_id, description, support_needed, needs_leadership_attention) on public.blockers to authenticated;
grant update (description, support_needed, needs_leadership_attention, resolved_at, resolution_note) on public.blockers to authenticated;
grant insert (initiative_id, message) on public.update_requests to authenticated;

-- Directory.
grant insert (name, kind, parent_id, description, website, email, phone, location, subject_areas, notes, custom_fields, is_archived)
  on public.departments to authenticated;
grant update (name, kind, parent_id, description, website, email, phone, location, subject_areas, notes, custom_fields, is_archived)
  on public.departments to authenticated;
grant insert (full_name, title, department_id, email, phone, office_location, other_contact_info, subject_areas, notes,
              custom_fields, is_archived) on public.contacts to authenticated;
grant update (full_name, title, department_id, email, phone, office_location, other_contact_info, subject_areas, notes,
              custom_fields, is_archived) on public.contacts to authenticated;
grant insert (member_id, department_id, contact_id, role_label, assigned_at) on public.relationship_owners to authenticated;
grant update (role_label, ended_at) on public.relationship_owners to authenticated;

-- Communications.
grant insert (occurred_at, responsible_member_id, contact_id, department_id, channel_id, subject, summary, status_id,
              questions_raised, source_url, outcome, closure_notes, custom_fields) on public.communications to authenticated;
grant update (occurred_at, responsible_member_id, contact_id, department_id, channel_id, subject, summary, status_id,
              questions_raised, source_url, outcome, closure_notes, custom_fields) on public.communications to authenticated;
grant insert (communication_id, member_id), delete on public.communication_participants to authenticated;
grant insert (communication_id, received_at, responder_contact_id, responder_name, summary) on public.communication_responses to authenticated;
grant update (received_at, responder_contact_id, responder_name, summary) on public.communication_responses to authenticated;
grant insert (communication_id, party, description, due_date, status) on public.communication_commitments to authenticated;
grant update (party, description, due_date, status) on public.communication_commitments to authenticated;

-- Tasks, decisions, documents, links.
grant insert (title, details, owner_id, due_date, status, initiative_id, communication_id) on public.tasks to authenticated;
grant update (title, details, owner_id, due_date, status, initiative_id, communication_id) on public.tasks to authenticated;
grant insert (title, decided_on, decided_by, description) on public.decisions to authenticated;
grant update (title, decided_on, decided_by, description) on public.decisions to authenticated;
grant insert (id, title, kind, storage_path, url, mime_type, size_bytes) on public.documents to authenticated;
grant update (title, is_archived) on public.documents to authenticated;
grant insert (a_type, a_id, b_type, b_id, note), delete on public.record_links to authenticated;

-- Personal workspace.
grant insert (visibility, title, body), delete on public.notebook_entries to authenticated;
grant update (visibility, title, body) on public.notebook_entries to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant insert (event, email_enabled), delete on public.notification_preferences to authenticated;
grant update (email_enabled) on public.notification_preferences to authenticated;
grant insert (name, description, definition), delete on public.saved_reports to authenticated;
grant update (name, description, definition) on public.saved_reports to authenticated;
grant insert (model, file_type, input_tokens, output_tokens, succeeded, error_code) on public.autofill_calls to authenticated;
-- calendar_feeds, reminder_log, audit_log: no client writes (security definer functions and triggers only).


-- -------------------------------------------------------------------------------------
-- 17. Storage buckets (policies on storage.objects arrive in task 1.3)
-- -------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('documents', 'documents', false, 52428800, array[
    'application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/heic',
    'text/plain', 'text/csv',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]),
  -- D8 logo: public so the sign-in page and emails can show it. No SVG (scripts).
  ('branding', 'branding', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
