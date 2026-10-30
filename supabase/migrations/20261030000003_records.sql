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
