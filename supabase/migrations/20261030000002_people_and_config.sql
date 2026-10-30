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
