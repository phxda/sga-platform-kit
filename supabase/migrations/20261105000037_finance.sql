-- =====================================================================================
-- Task 11.1: the finance tracker's schema, access rules and audit trail.
--
-- Finance requests are a record type of their own (FIN- refs), with a dated actions log,
-- an editable status list (each status mapped to a fixed kind, like the other Settings
-- lists) and documents attached through record_links, as on every other record.
--
-- Access (SGA, 2026-11-05): only members holding a current position in the Finance
-- committee (any tier) and Leadership. That is the capability `finance_access`: Leadership
-- has it through its tier like every capability (D3); everyone else gets it from a current
-- position whose committee is Finance, which private.current_capabilities() now adds. Being
-- on the Finance roster without a position does not grant it, and neither does a position
-- affiliated with Executive (the Treasurer, for example); administrators give someone access
-- by assigning them a Finance position. Everyone else reads nothing and writes nothing:
-- not the requests, their actions, the status list, their changelog, their links, nor a
-- document attached only to a finance request.
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- 1. Types, the ref sequence and the kind rule
-- -------------------------------------------------------------------------------------

-- Fixed kinds behind the editable status labels (metrics and reminders count by kind, so
-- renaming or adding a status never breaks them). paid, denied and withdrawn are closed.
create type public.finance_status_kind as enum (
  'requested', 'in_review', 'approved', 'paid', 'denied', 'withdrawn'
);

-- The one definition of "closed" for finance requests.
create function private.finance_kind_is_closed(p_kind public.finance_status_kind)
returns boolean
language sql immutable parallel safe
set search_path = ''
as $$
  select p_kind in ('paid', 'denied', 'withdrawn')
$$;

create sequence public.finance_request_ref_seq;


-- -------------------------------------------------------------------------------------
-- 2. Tables
-- -------------------------------------------------------------------------------------

-- Settings > Finance statuses (task 11.4): the same list pattern as initiative and
-- communication statuses. An entry in use can't be deleted (foreign keys) or moved between
-- open and closed kinds (SG003); archive it instead.
create table public.finance_statuses (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(btrim(label)) between 1 and 60),
  kind public.finance_status_kind not null,
  description text,
  sort_order integer not null default 0,
  is_default boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_statuses_default_is_open check (not (is_default and private.finance_kind_is_closed(kind)))
);
create unique index finance_statuses_label on public.finance_statuses (lower(label));
create unique index finance_statuses_one_default on public.finance_statuses (is_default) where is_default;

-- A request for SGA money. Amounts are integer cents; the UI formats them as dollars.
create table public.finance_requests (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,                                          -- FIN-0001 (trigger)
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null check (length(btrim(description)) >= 1),
  requested_amount_cents integer not null check (requested_amount_cents >= 0),
  approved_amount_cents integer check (approved_amount_cents >= 0),
  status_id uuid not null references public.finance_statuses (id),
  -- Required on entering a closed kind (trigger, SG010).
  outcome_note text,
  po_invoice_number text check (length(btrim(po_invoice_number)) between 1 and 100),
  -- The due date, or the payment date once paid. Reminders use it (task 11.4).
  due_date date,
  sga_contact_member_id uuid references public.members (id) default private.current_member_id(),
  -- The RSO's point of contact: free text, not a directory contact (SGA, 2026-11-05).
  rso_name text check (length(btrim(rso_name)) between 1 and 200),
  rso_email text check (length(rso_email) <= 254 and rso_email ~ '^[^@\s]+@[^@\s]+$'),
  is_archived boolean not null default false,
  status_changed_at timestamptz not null,                            -- system (insert: created_at)
  closed_at timestamptz,                                             -- system
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, ref), 'A')
    || setweight(to_tsvector('english'::regconfig, title), 'A')
    || setweight(to_tsvector('simple'::regconfig, coalesce(rso_name, '')), 'A')
    || setweight(to_tsvector('simple'::regconfig, coalesce(po_invoice_number, '')), 'B')
    || setweight(to_tsvector('english'::regconfig, description), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members (id)
);
create index finance_requests_status on public.finance_requests (status_id);
create index finance_requests_contact on public.finance_requests (sga_contact_member_id)
  where sga_contact_member_id is not null;
create index finance_requests_due_open on public.finance_requests (due_date) where closed_at is null;
create index finance_requests_created on public.finance_requests (created_at desc);
create index finance_requests_search on public.finance_requests using gin (search_vector);
create index finance_requests_title_trgm on public.finance_requests using gin (title extensions.gin_trgm_ops);
create index finance_requests_rso_trgm on public.finance_requests using gin (lower(rso_name) extensions.gin_trgm_ops)
  where rso_name is not null;

-- The dated actions log: what was done, on which day, by whom, and the status it set.
create table public.finance_actions (
  id uuid primary key default gen_random_uuid(),
  finance_request_id uuid not null references public.finance_requests (id) on delete cascade,
  occurred_on date not null default private.app_today(),
  -- The member who took the action (defaults to whoever logs it).
  member_id uuid references public.members (id) default private.current_member_id(),
  note text not null check (length(btrim(note)) >= 1),
  -- The status this action moved the request to, if it changed it (trigger).
  status_id uuid references public.finance_statuses (id),
  created_at timestamptz not null default now(),
  created_by uuid references public.members (id) default private.current_member_id(),
  updated_at timestamptz not null default now()
);
create index finance_actions_request on public.finance_actions (finance_request_id, occurred_on desc, created_at desc);
create index finance_actions_member on public.finance_actions (member_id) where member_id is not null;


-- -------------------------------------------------------------------------------------
-- 3. Access: finance_access (ARCHITECTURE.md 5.2 and 5.4)
-- -------------------------------------------------------------------------------------

-- Leadership's tier grants finance_access, like every capability (D3).
create or replace function private.tier_capabilities(p_tier public.tier)
returns text[]
language sql immutable parallel safe
set search_path = ''
as $$
  select case p_tier
    when 'viewer' then array[
      'view_records'
    ]
    when 'executive' then array[
      'view_records', 'log_records'
    ]
    when 'senator' then array[
      'view_records', 'log_records',
      'create_initiative', 'edit_owned_initiative', 'abandon_own_initiative', 'own_senator_report'
    ]
    when 'committee_lead' then array[
      'view_records', 'log_records',
      'create_initiative', 'edit_owned_initiative', 'abandon_own_initiative', 'own_senator_report',
      'edit_committee_initiative', 'request_update_committee', 'committee_report_own',
      'manage_committee_roster', 'assign_relationship_owners'
    ]
    when 'leadership' then array[
      'view_records', 'log_records',
      'create_initiative', 'edit_owned_initiative', 'abandon_own_initiative', 'own_senator_report',
      'edit_committee_initiative', 'request_update_committee', 'committee_report_own',
      'manage_committee_roster', 'assign_relationship_owners',
      'edit_any_initiative', 'abandon_any_initiative', 'request_update_any', 'view_all_calendars',
      'committee_report_any', 'reports_tab', 'administer', 'edit_any_record', 'read_shared_notebooks',
      'finance_access'
    ]
  end
$$;

-- The Finance committee: the standing committee seeded with the slug 'finance' (seed.sql).
-- Committees are not renamed or re-slugged in the app; if one ever were, Finance access
-- would follow the slug, so keep it.
create function private.finance_committee_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select c.id from public.committees c where c.slug = 'finance' and c.kind = 'standing'
$$;

-- The caller holds a current position in the Finance committee, of any tier: a Chair or
-- Vice Chair assigned to Finance, or a position whose fixed affiliation is Finance.
create function private.holds_finance_position()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.current_position_assignments() a
    where a.committee_id = private.finance_committee_id()
  )
$$;

-- The union of the caller's tiers' capabilities (D1), plus finance_access for a Finance
-- position, in canonical order. has_capability and my_access() both read this.
create or replace function private.current_capabilities()
returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(c order by array_position(private.all_capabilities(), c)), '{}')
  from (
    select c
    from unnest(private.current_tiers()) t
    cross join lateral unnest(private.tier_capabilities(t)) c
    union
    select 'finance_access' where private.holds_finance_position()
  ) caps
$$;


-- -------------------------------------------------------------------------------------
-- 4. Triggers: refs, stamps, the status rules and the actions log
-- -------------------------------------------------------------------------------------

create trigger finance_requests_ref before insert or update of ref on public.finance_requests
  for each row execute function private.assign_ref('FIN', 'public.finance_request_ref_seq');

create trigger finance_statuses_stamp before update on public.finance_statuses
  for each row execute function private.stamp_updated();
create trigger finance_requests_stamp before update on public.finance_requests
  for each row execute function private.stamp_updated('with_actor');
create trigger finance_actions_stamp before update on public.finance_actions
  for each row execute function private.stamp_updated();

-- The abandon-style guard: a request enters a closed kind (paid, denied, withdrawn) only
-- with an outcome note (SG010), by every route. Also keeps status_changed_at (the stall
-- clock for task 11.4) and closed_at.
create function private.finance_request_rules()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_closed boolean;
  v_was_closed boolean;
begin
  select private.finance_kind_is_closed(s.kind) into v_closed
    from public.finance_statuses s where s.id = new.status_id;

  if v_closed and coalesce(btrim(new.outcome_note), '') = '' then
    raise exception 'Add an outcome note before closing a finance request'
      using errcode = 'SG010', hint = 'finance_outcome_required';
  end if;

  -- Clients can't write these columns (no grants), so a supplied value comes from a seed or import.
  if tg_op = 'INSERT' then
    new.status_changed_at := coalesce(new.status_changed_at, new.created_at);
    new.closed_at := case when v_closed then coalesce(new.closed_at, new.status_changed_at) end;
  elsif new.status_id is distinct from old.status_id then
    select private.finance_kind_is_closed(s.kind) into v_was_closed
      from public.finance_statuses s where s.id = old.status_id;
    new.status_changed_at := now();
    if v_closed then
      if not coalesce(v_was_closed, false) then
        new.closed_at := now();
      end if;
    else
      new.closed_at := null;
    end if;
  end if;
  return new;
end
$$;

create trigger finance_requests_rules before insert or update on public.finance_requests
  for each row execute function private.finance_request_rules();

-- Logging an action with a status moves the request to it, in the same statement, so "log
-- an action and change the status" is one write. Security invoker on purpose: the update
-- runs as the caller, so row security and the SG010 guard apply exactly as for a direct
-- edit. Closing through an action uses the action's note as the outcome note when the
-- request has none yet (as D7's abandon reason becomes the outcome explanation). A status
-- equal to the current one is not a change and is not recorded.
create function private.finance_action_apply_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_current uuid;
  v_closing boolean;
begin
  if new.status_id is null then
    return new;
  end if;
  select r.status_id into v_current from public.finance_requests r where r.id = new.finance_request_id;
  if not found then
    -- Not visible to the caller: the insert's own policy refuses the row.
    return new;
  end if;
  if v_current = new.status_id then
    new.status_id := null;
    return new;
  end if;
  select private.finance_kind_is_closed(s.kind) into v_closing
    from public.finance_statuses s where s.id = new.status_id;
  update public.finance_requests r
     set status_id = new.status_id,
         outcome_note = case
           when coalesce(v_closing, false) and coalesce(btrim(r.outcome_note), '') = '' then new.note
           else r.outcome_note
         end
   where r.id = new.finance_request_id;
  return new;
end
$$;

create trigger finance_actions_apply_status before insert on public.finance_actions
  for each row execute function private.finance_action_apply_status();

-- Statuses can't move between open and closed kinds while records use them (SG003). The
-- function now covers finance statuses too; the other two branches are unchanged.
create or replace function private.lock_status_kind()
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
    if tg_table_name = 'finance_statuses'
       and private.finance_kind_is_closed(old.kind::text::public.finance_status_kind)
           <> private.finance_kind_is_closed(new.kind::text::public.finance_status_kind)
       and exists (select 1 from public.finance_requests r where r.status_id = new.id) then
      raise exception 'Move finance requests out of "%" before changing it between open and closed', old.label
        using errcode = 'SG003';
    end if;
  end if;
  return new;
end
$$;

create trigger finance_statuses_lock_kind before update of kind on public.finance_statuses
  for each row execute function private.lock_status_kind();


-- -------------------------------------------------------------------------------------
-- 5. Record links and documents: finance requests are linkable, and private
-- -------------------------------------------------------------------------------------

create or replace function private.record_exists(p_type public.record_type, p_id uuid)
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
    when 'finance_request' then exists (select 1 from public.finance_requests where id = p_id)
  end
$$;

create trigger finance_requests_delete_links after delete on public.finance_requests
  for each row execute function private.delete_record_links('finance_request');

-- A document linked to a record everyone with view_records reads (anything but another
-- document or a finance request). private.document_is_attached (any record) still decides
-- whether a file is shared evidence that only Leadership may replace or delete.
create function private.document_is_attached_to_shared_record(p_document_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.record_links l
    where (l.a_type = 'document' and l.a_id = p_document_id and l.b_type not in ('document', 'finance_request'))
       or (l.b_type = 'document' and l.b_id = p_document_id and l.a_type not in ('document', 'finance_request'))
  )
$$;

-- A document linked to a finance request.
create function private.document_is_attached_to_finance(p_document_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.record_links l
    where (l.a_type = 'document' and l.a_id = p_document_id and l.b_type = 'finance_request')
       or (l.b_type = 'document' and l.b_id = p_document_id and l.a_type = 'finance_request')
  )
$$;

-- Read a document (and its file): the uploader, Leadership, anyone who reads records once
-- it is attached to a shared record, or a member with finance_access once it is attached
-- to a finance request. A document attached only to finance requests (an invoice) is
-- invisible to everyone else.
create or replace function private.can_read_document(p_document_id uuid)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
begin
  if v_member is null or p_document_id is null then
    return false;
  end if;
  if exists (select 1 from public.documents d where d.id = p_document_id and d.uploaded_by = v_member) then
    return true;
  end if;
  if private.has_capability('edit_any_record') then
    return true;
  end if;
  if private.has_capability('view_records') and private.document_is_attached_to_shared_record(p_document_id) then
    return true;
  end if;
  return private.has_capability('finance_access') and private.document_is_attached_to_finance(p_document_id);
end
$$;

-- Same rule as private.can_read_document, with statement-level subqueries.
alter policy documents_select_reader on public.documents
  using (
    uploaded_by = (select private.current_member_id())
    or (select private.has_capability('edit_any_record'))
    or ((select private.has_capability('view_records')) and private.document_is_attached_to_shared_record(id))
    or ((select private.has_capability('finance_access')) and private.document_is_attached_to_finance(id))
  );

-- Links with a finance request at either end are read, made and removed only with
-- finance_access. Making one also needs log_records, as for every link and document, so a
-- Viewer-tier Finance position reads and edits requests and logs actions but attaches
-- nothing. Any Finance logger may remove a finance link (the requests are worked on
-- jointly). Links between other records keep their rules.
alter policy record_links_select_reader on public.record_links
  using (
    (a_type <> 'finance_request' and b_type <> 'finance_request'
      and (select private.has_capability('view_records')))
    or ((a_type = 'finance_request' or b_type = 'finance_request')
      and (select private.has_capability('finance_access')))
  );
alter policy record_links_insert_logger on public.record_links
  with check (
    (select private.has_capability('log_records'))
    and (a_type <> 'document' or private.can_read_document(a_id))
    and (b_type <> 'document' or private.can_read_document(b_id))
    and ((a_type <> 'finance_request' and b_type <> 'finance_request')
      or (select private.has_capability('finance_access')))
  );
alter policy record_links_delete_editor on public.record_links
  using (
    (a_type <> 'finance_request' and b_type <> 'finance_request' and (
      (created_by = (select private.current_member_id()) and (select private.has_capability('log_records')))
      or (select private.has_capability('edit_any_record'))
      or (a_type = 'initiative' and private.can_edit_initiative(a_id))
      or (b_type = 'initiative' and private.can_edit_initiative(b_id))
    ))
    or ((a_type = 'finance_request' or b_type = 'finance_request')
      and (select private.has_capability('finance_access'))
      and (select private.has_capability('log_records')))
  );


-- -------------------------------------------------------------------------------------
-- 6. Changelog: every change to a request, its actions and its attachments
-- -------------------------------------------------------------------------------------

alter table public.audit_log drop constraint audit_log_entity_type_check;
alter table public.audit_log add constraint audit_log_entity_type_check
  check (entity_type in ('initiative', 'communication', 'member', 'position', 'finance_request'));

alter policy audit_log_select_reader on public.audit_log
  using (
    (entity_type in ('initiative', 'communication') and (select private.has_capability('view_records')))
    or (entity_type in ('member', 'position') and (select private.has_capability('administer')))
    or (entity_type = 'finance_request' and (select private.has_capability('finance_access')))
  );

-- Labels for the changelog. Unchanged for every existing table; finance adds its status
-- list, the SGA point of contact, amounts as dollars and an action's note.
create or replace function private.audit_display(p_table text, p_column text, p_row jsonb)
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
    elsif p_table = 'finance_actions' then
      return left(p_row ->> 'note', 500);
    end if;
    return coalesce(p_row ->> 'ref', p_row ->> 'title', p_row ->> 'subject', p_row ->> 'name', p_row ->> 'display_name');
  end if;

  if p_column like 'custom_fields.%' then
    return left(p_row #>> array['custom_fields', substr(p_column, 15)], 500);
  end if;

  if p_row ->> p_column is null then
    return null;
  end if;

  if p_column in ('requested_amount_cents', 'approved_amount_cents') then
    return '$' || to_char((p_row ->> p_column)::numeric / 100, 'FM999,999,999,990.00');
  end if;

  if p_column in ('status_id', 'outcome_id', 'category_id', 'channel_id', 'contact_id', 'department_id',
                  'originating_member_id', 'responsible_member_id', 'member_id', 'committee_id', 'position_id',
                  'sga_contact_member_id') then
    v_id := (p_row ->> p_column)::uuid;
  end if;

  return case
    when p_column = 'status_id' and p_table = 'communications'
      then (select s.label from public.communication_statuses s where s.id = v_id)
    when p_column = 'status_id' and p_table in ('finance_requests', 'finance_actions')
      then (select s.label from public.finance_statuses s where s.id = v_id)
    when p_column = 'status_id'
      then (select s.label from public.initiative_statuses s where s.id = v_id)
    when p_column = 'outcome_id' then (select o.label from public.outcomes o where o.id = v_id)
    when p_column = 'category_id' then (select c.label from public.categories c where c.id = v_id)
    when p_column = 'channel_id' then (select c.label from public.communication_channels c where c.id = v_id)
    when p_column = 'contact_id' then (select c.full_name from public.contacts c where c.id = v_id)
    when p_column = 'department_id' then (select d.name from public.departments d where d.id = v_id)
    when p_column in ('originating_member_id', 'responsible_member_id', 'member_id', 'sga_contact_member_id')
      then (select m.display_name from public.members m where m.id = v_id)
    when p_column = 'committee_id' then (select c.name from public.committees c where c.id = v_id)
    when p_column = 'position_id' then (select p.name from public.positions p where p.id = v_id)
    else left(p_row ->> p_column, 500)
  end;
end
$$;

create trigger finance_requests_audit after insert or update or delete on public.finance_requests
  for each row execute function private.audit_changes('finance_request', 'id');
create trigger finance_actions_audit after insert or update or delete on public.finance_actions
  for each row execute function private.audit_changes('finance_request', 'finance_request_id');

-- A linked record's label for the changelog: its ref and title, or a document's title.
create function private.record_label(p_type public.record_type, p_id uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select case p_type
    when 'initiative' then (select r.ref || ' ' || r.title from public.initiatives r where r.id = p_id)
    when 'communication' then (select r.ref || ' ' || r.subject from public.communications r where r.id = p_id)
    when 'decision' then (select r.ref || ' ' || r.title from public.decisions r where r.id = p_id)
    when 'document' then (select r.title from public.documents r where r.id = p_id)
    when 'contact' then (select r.ref || ' ' || r.full_name from public.contacts r where r.id = p_id)
    when 'department' then (select r.ref || ' ' || r.name from public.departments r where r.id = p_id)
    when 'finance_request' then (select r.ref || ' ' || r.title from public.finance_requests r where r.id = p_id)
  end
$$;

-- Attaching or removing a document or a linked record is a change to the request: one
-- changelog row per finance end of the link (table record_links, insert or delete).
create function private.audit_finance_links()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_link public.record_links%rowtype;
  v_actor uuid := private.current_member_id();
  v_end record;
  v_value jsonb;
  v_display text;
begin
  if tg_op = 'INSERT' then v_link := new; else v_link := old; end if;
  for v_end in
    select v_link.a_id as finance_id, v_link.b_type as other_type, v_link.b_id as other_id
     where v_link.a_type = 'finance_request'
    union all
    select v_link.b_id, v_link.a_type, v_link.a_id
     where v_link.b_type = 'finance_request'
  loop
    v_value := jsonb_build_object('linked_type', v_end.other_type, 'linked_id', v_end.other_id, 'note', v_link.note);
    v_display := private.record_label(v_end.other_type, v_end.other_id);
    if tg_op = 'INSERT' then
      insert into public.audit_log (entity_type, entity_id, table_name, row_id, action, new_value, new_display, actor_id)
      values ('finance_request', v_end.finance_id, 'record_links', v_link.id, 'insert', v_value, v_display, v_actor);
    else
      insert into public.audit_log (entity_type, entity_id, table_name, row_id, action, old_value, old_display, actor_id)
      values ('finance_request', v_end.finance_id, 'record_links', v_link.id, 'delete', v_value, v_display, v_actor);
    end if;
  end loop;
  return null;
end
$$;

create trigger record_links_finance_audit after insert or delete on public.record_links
  for each row execute function private.audit_finance_links();


-- -------------------------------------------------------------------------------------
-- 7. Row security and grants
-- -------------------------------------------------------------------------------------

alter table public.finance_statuses enable row level security;
alter table public.finance_requests enable row level security;
alter table public.finance_actions enable row level security;

-- The status list: read with finance_access, maintained by Leadership in Settings. Deleting
-- an entry in use fails on its foreign keys; archive it instead.
create policy finance_statuses_select_finance on public.finance_statuses for select to authenticated
  using ((select private.has_capability('finance_access')));
create policy finance_statuses_insert_admin on public.finance_statuses for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy finance_statuses_update_admin on public.finance_statuses for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));
create policy finance_statuses_delete_admin on public.finance_statuses for delete to authenticated
  using ((select private.has_capability('administer')));

-- Requests and their actions: finance_access reads and writes; nothing is deleted (archive).
create policy finance_requests_select_finance on public.finance_requests for select to authenticated
  using ((select private.has_capability('finance_access')));
create policy finance_requests_insert_finance on public.finance_requests for insert to authenticated
  with check ((select private.has_capability('finance_access')));
create policy finance_requests_update_finance on public.finance_requests for update to authenticated
  using ((select private.has_capability('finance_access')))
  with check ((select private.has_capability('finance_access')));

create policy finance_actions_select_finance on public.finance_actions for select to authenticated
  using ((select private.has_capability('finance_access')));
create policy finance_actions_insert_finance on public.finance_actions for insert to authenticated
  with check ((select private.has_capability('finance_access')));
create policy finance_actions_update_finance on public.finance_actions for update to authenticated
  using ((select private.has_capability('finance_access')))
  with check ((select private.has_capability('finance_access')));

-- Anonymous visitors read nothing; signed-in members write only the columns below (actor
-- and system columns are never granted, ARCHITECTURE.md 3.1).
revoke all on public.finance_statuses, public.finance_requests, public.finance_actions from public, anon;
revoke all on sequence public.finance_request_ref_seq from public, anon, authenticated;
grant select on public.finance_statuses, public.finance_requests, public.finance_actions to authenticated;

grant insert (label, kind, description, sort_order, is_default, is_archived), delete
  on public.finance_statuses to authenticated;
grant update (label, kind, description, sort_order, is_default, is_archived)
  on public.finance_statuses to authenticated;
grant insert (title, description, requested_amount_cents, approved_amount_cents, status_id, outcome_note,
              po_invoice_number, due_date, sga_contact_member_id, rso_name, rso_email, is_archived)
  on public.finance_requests to authenticated;
grant update (title, description, requested_amount_cents, approved_amount_cents, status_id, outcome_note,
              po_invoice_number, due_date, sga_contact_member_id, rso_name, rso_email, is_archived)
  on public.finance_requests to authenticated;
grant insert (finance_request_id, occurred_on, member_id, note, status_id) on public.finance_actions to authenticated;
grant update (occurred_on, member_id, note) on public.finance_actions to authenticated;

revoke execute on function
  private.finance_kind_is_closed(public.finance_status_kind),
  private.finance_committee_id(),
  private.holds_finance_position(),
  private.finance_request_rules(),
  private.finance_action_apply_status(),
  private.document_is_attached_to_shared_record(uuid),
  private.document_is_attached_to_finance(uuid),
  private.record_label(public.record_type, uuid),
  private.audit_finance_links()
from public, anon;
grant execute on function
  private.finance_kind_is_closed(public.finance_status_kind),
  private.finance_committee_id(),
  private.holds_finance_position(),
  private.finance_request_rules(),
  private.finance_action_apply_status(),
  private.document_is_attached_to_shared_record(uuid),
  private.document_is_attached_to_finance(uuid),
  private.record_label(public.record_type, uuid),
  private.audit_finance_links()
to authenticated, service_role;
