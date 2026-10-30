-- =====================================================================================
-- Task 1.3: permission helpers (ARCHITECTURE.md sections 5.1, 5.2 and 5.4).
--
-- Tiers grant capabilities; a member's capabilities are the union over their current
-- positions' tiers (D1). Nothing is cached in the JWT or the session: every helper reads
-- member_positions and positions.tier when it runs, so moving a position to another tier
-- or ending an assignment changes access on the member's next statement, with no deploy.
--
-- Every helper is in schema private (not exposed through the Data API), security definer
-- (it reads rows the caller may not), with search_path '' and fully qualified names. All of
-- them build on private.current_member_id(), which is null unless the caller is an active
-- member, so invited, deactivated and anonymous callers get false or empty everywhere.
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- 1. Tiers and capabilities
-- -------------------------------------------------------------------------------------

-- The capabilities each tier grants, cumulative from Viewer to Leadership. This is the SQL
-- mirror of TIER_CAPABILITIES in src/lib/permissions.ts; src/lib/permissions.test.ts parses
-- this function and fails when the two differ, so change both in the same commit (a new
-- migration with `create or replace function private.tier_capabilities`).
create function private.tier_capabilities(p_tier public.tier)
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
      'committee_report_any', 'reports_tab', 'administer', 'edit_any_record', 'read_shared_notebooks'
    ]
  end
$$;

-- Every capability that exists. Leadership has all of them (D3).
create function private.all_capabilities()
returns text[]
language sql immutable parallel safe
set search_path = ''
as $$
  select private.tier_capabilities('leadership')
$$;

-- The caller's current position assignments: assigned_at <= now() and not yet ended.
-- The one definition of "current" that every other helper uses. A position's committee is
-- the assignment's (chairs, vice chairs) or the position's fixed affiliation (Executive).
create function private.current_position_assignments()
returns table (position_id uuid, tier public.tier, committee_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select mp.position_id, p.tier, coalesce(mp.committee_id, p.committee_id)
  from public.member_positions mp
  join public.positions p on p.id = mp.position_id
  where mp.member_id = private.current_member_id()
    and mp.assigned_at <= now()
    and (mp.ended_at is null or mp.ended_at > now())
$$;

-- Tiers of the caller's current positions, least to most access.
create function private.current_tiers()
returns public.tier[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct a.tier order by a.tier), '{}')
  from private.current_position_assignments() a
$$;

-- The union of the caller's tiers' capabilities (D1), in canonical order.
create function private.current_capabilities()
returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(c order by array_position(private.all_capabilities(), c)), '{}')
  from (
    select distinct c
    from unnest(private.current_tiers()) t
    cross join lateral unnest(private.tier_capabilities(t)) c
  ) caps
$$;

-- True when any current tier grants the capability. An unknown name raises (22023) rather
-- than quietly returning false, so a misspelt capability in a policy fails loudly.
create function private.has_capability(p_capability text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_capability is null or not (p_capability = any (private.all_capabilities())) then
    raise exception 'Unknown capability "%"', p_capability using errcode = '22023';
  end if;
  return p_capability = any (private.current_capabilities());
end
$$;


-- -------------------------------------------------------------------------------------
-- 2. Committee scope
-- -------------------------------------------------------------------------------------

-- Committees of the caller's current committee_lead-tier positions (chairs and vice chairs
-- by default, D1). Committee-scoped capabilities apply to these committees only.
create function private.lead_committee_ids()
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct a.committee_id), '{}')
  from private.current_position_assignments() a
  where a.tier = 'committee_lead'
    and a.committee_id is not null
$$;

create function private.is_committee_lead(p_committee_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(p_committee_id = any (private.lead_committee_ids()), false)
$$;

-- Every committee the caller is affiliated with at a moment: positions (chair, vice chair,
-- Executive-group positions) and roster memberships, from member_affiliations.
create function private.my_committee_ids(p_at timestamptz default now())
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct a.committee_id), '{}')
  from public.member_affiliations a
  where a.member_id = private.current_member_id()
    and a.starts_at <= p_at
    and (a.ends_at is null or a.ends_at > p_at)
$$;

-- Manage a committee's roster: Leadership, or a Committee Lead of that committee.
create function private.can_manage_roster(p_committee_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_capability('administer')
      or (private.has_capability('manage_committee_roster') and private.is_committee_lead(p_committee_id))
$$;

-- Generate a committee's report (D4): Leadership for any committee, a Committee Lead for
-- their own. Report functions (7.1) call this and raise for anyone else.
create function private.can_view_committee_report(p_committee_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_capability('committee_report_any')
      or (private.has_capability('committee_report_own') and private.is_committee_lead(p_committee_id))
$$;


-- -------------------------------------------------------------------------------------
-- 3. Record-level rules
-- -------------------------------------------------------------------------------------

-- Edit an initiative: Leadership any; a Committee Lead any initiative of a committee they
-- lead (initiative_committees: category or committee owner); Senators and up when they are
-- the originator, a member owner, or affiliated with an owner committee. Viewer and
-- Executive tiers can't edit even when listed as owners (ARCHITECTURE.md 5.2 note 1).
create function private.can_edit_initiative(p_initiative_id uuid)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_caps text[];
begin
  if v_member is null or p_initiative_id is null then
    return false;
  end if;
  v_caps := private.current_capabilities();

  if 'edit_any_initiative' = any (v_caps) then
    return true;
  end if;

  if 'edit_committee_initiative' = any (v_caps) and exists (
    select 1
    from public.initiative_committees ic
    where ic.initiative_id = p_initiative_id
      and ic.committee_id = any (private.lead_committee_ids())
  ) then
    return true;
  end if;

  if 'edit_owned_initiative' = any (v_caps) then
    return exists (
      select 1 from public.initiatives i
      where i.id = p_initiative_id and i.originating_member_id = v_member
    ) or exists (
      select 1 from public.initiative_owners o
      where o.initiative_id = p_initiative_id
        and (o.member_id = v_member or o.committee_id = any (private.my_committee_ids()))
    );
  end if;

  return false;
end
$$;

-- Abandon (D7): any move into or out of a discontinued kind. Leadership any; Senators and
-- Committee Leads only initiatives they originated. A lead who isn't the originator can't.
create function private.can_abandon_initiative(p_initiative_id uuid)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_caps text[];
begin
  if v_member is null or p_initiative_id is null then
    return false;
  end if;
  v_caps := private.current_capabilities();

  if 'abandon_any_initiative' = any (v_caps) then
    return true;
  end if;

  return 'abandon_own_initiative' = any (v_caps) and exists (
    select 1 from public.initiatives i
    where i.id = p_initiative_id and i.originating_member_id = v_member
  );
end
$$;

-- Request an update (5.3): Leadership any; a Committee Lead for initiatives of a committee
-- they lead.
create function private.can_request_update(p_initiative_id uuid)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_caps text[] := private.current_capabilities();
begin
  if p_initiative_id is null then
    return false;
  end if;
  if 'request_update_any' = any (v_caps) then
    return true;
  end if;
  return 'request_update_committee' = any (v_caps) and exists (
    select 1
    from public.initiative_committees ic
    where ic.initiative_id = p_initiative_id
      and ic.committee_id = any (private.lead_committee_ids())
  );
end
$$;

-- Edit a communication and its participants, responses and commitments: Leadership any;
-- otherwise a member who can log records and created it, is responsible for it, or took
-- part in it.
create function private.can_edit_communication(p_communication_id uuid)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_caps text[];
begin
  if v_member is null or p_communication_id is null then
    return false;
  end if;
  v_caps := private.current_capabilities();

  if 'edit_any_record' = any (v_caps) then
    return true;
  end if;

  return 'log_records' = any (v_caps) and (
    exists (
      select 1 from public.communications c
      where c.id = p_communication_id
        and (c.created_by = v_member or c.responsible_member_id = v_member)
    ) or exists (
      select 1 from public.communication_participants p
      where p.communication_id = p_communication_id and p.member_id = v_member
    )
  );
end
$$;

-- A document is attached when a link joins it to a record that isn't another document.
-- Every such record (initiative, communication, decision, contact, department) is readable
-- with view_records, so an attached document is readable by everyone who can read records.
create function private.document_is_attached(p_document_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.record_links l
    where (l.a_type = 'document' and l.a_id = p_document_id and l.b_type <> 'document')
       or (l.b_type = 'document' and l.b_id = p_document_id and l.a_type <> 'document')
  )
$$;

-- Read a document (and its file): the uploader, Leadership (edit_any_record), or anyone who
-- can read records once it is attached to one. An unattached upload stays private.
create function private.can_read_document(p_document_id uuid)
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
  return private.has_capability('view_records') and private.document_is_attached(p_document_id);
end
$$;

create function private.initiative_status_kind(p_status_id uuid)
returns public.status_kind
language sql stable security definer
set search_path = ''
as $$
  select s.kind from public.initiative_statuses s where s.id = p_status_id
$$;


-- -------------------------------------------------------------------------------------
-- 4. Storage: files in the documents bucket follow their document (section 5.6)
-- -------------------------------------------------------------------------------------

-- Object names are '<document id>/<file name>'. The document id, or null when the first
-- folder isn't a uuid (so a malformed name never raises inside a policy).
create function private.document_folder_id(p_name text)
returns uuid
language sql immutable parallel safe
set search_path = ''
as $$
  select case
    when strpos(p_name, '/') > 0
     and split_part(p_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(p_name, '/', 1)::uuid
  end
$$;

-- Upload: members who can log records, into a folder no one else owns (no other member's
-- documents row, and no other member's objects, already use that id).
create function private.can_upload_document_object(p_name text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_folder uuid := private.document_folder_id(p_name);
begin
  if v_member is null or v_folder is null or not private.has_capability('log_records') then
    return false;
  end if;
  return not exists (
    select 1 from public.documents d
    where d.id = v_folder and d.uploaded_by is distinct from v_member
  ) and not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'documents'
      and private.document_folder_id(o.name) = v_folder
      and o.owner_id is distinct from (select auth.uid())::text
  );
end
$$;

-- Read a stored file: whoever can read its document. Between upload and the documents row
-- being saved (3.10 uploads first), only the person who uploaded it, and Leadership.
create function private.can_read_document_object(p_name text, p_owner_id text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_folder uuid := private.document_folder_id(p_name);
begin
  if v_folder is null or private.current_member_id() is null then
    return false;
  end if;
  if exists (select 1 from public.documents d where d.id = v_folder) then
    return private.can_read_document(v_folder);
  end if;
  return p_owner_id = (select auth.uid())::text or private.has_capability('edit_any_record');
end
$$;

-- Replace or delete a stored file: its document's uploader (while they can log records) or
-- Leadership; an unregistered upload, the person who uploaded it.
create function private.can_manage_document_object(p_name text, p_owner_id text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_folder uuid := private.document_folder_id(p_name);
  v_uploader uuid;
begin
  if v_member is null or v_folder is null then
    return false;
  end if;
  if private.has_capability('edit_any_record') then
    return true;
  end if;
  select d.uploaded_by into v_uploader from public.documents d where d.id = v_folder;
  if found then
    return v_uploader = v_member and private.has_capability('log_records');
  end if;
  return p_owner_id = (select auth.uid())::text;
end
$$;


-- -------------------------------------------------------------------------------------
-- 5. Guards that compare old and new values (policies can't see the old row)
-- -------------------------------------------------------------------------------------

-- D7 abandon rule and the originator rule, for every route: forms, the abandon action, the
-- status field, a kanban drop, a progress update that changes status, the API.
--   SG008: entering or leaving a discontinued kind needs abandon rights.
--   SG009: only Leadership changes who originated an initiative.
-- Security invoker on purpose: current_user is then the caller's role. Seeds and imports
-- (postgres), the job (service_role) and security definer RPCs (owned by postgres, which
-- re-check permissions themselves, e.g. abandon_initiative in 3.6) are trusted; every
-- signed-in session (authenticated) is checked. The trigger name sorts before
-- initiatives_status_rules, so a missing right is reported before a missing outcome.
create function private.guard_initiative_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old_kind public.status_kind;
  v_new_kind public.status_kind;
  v_member uuid;
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  v_member := private.current_member_id();
  v_new_kind := private.initiative_status_kind(new.status_id);

  if tg_op = 'INSERT' then
    if v_new_kind = 'discontinued'
       and not (private.has_capability('abandon_any_initiative')
                or (private.has_capability('abandon_own_initiative') and new.originating_member_id = v_member)) then
      raise exception 'Only the person who started an initiative, or SGA leadership, can mark it abandoned'
        using errcode = 'SG008', hint = 'abandon_not_allowed';
    end if;
    return new;
  end if;

  v_old_kind := private.initiative_status_kind(old.status_id);
  if (v_old_kind = 'discontinued') is distinct from (v_new_kind = 'discontinued')
     and not private.can_abandon_initiative(old.id) then
    raise exception 'Only the person who started this initiative, or SGA leadership, can mark it abandoned or reopen it'
      using errcode = 'SG008', hint = 'abandon_not_allowed';
  end if;

  if new.originating_member_id is distinct from old.originating_member_id
     and not private.has_capability('edit_any_initiative') then
    raise exception 'Only SGA leadership can change who started an initiative'
      using errcode = 'SG009', hint = 'forbidden_change';
  end if;

  return new;
end
$$;

create trigger initiatives_abandon_guard
  before insert or update of status_id, originating_member_id on public.initiatives
  for each row execute function private.guard_initiative_changes();


-- -------------------------------------------------------------------------------------
-- 6. The caller's access, for the app shell and route guards (section 5.4)
-- -------------------------------------------------------------------------------------

-- { member_id, tiers, capabilities, lead_committee_ids, committee_ids }. The app reads it
-- once per request and uses it only to show or hide UI; the database enforces.
create function public.my_access()
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'member_id', private.current_member_id(),
    'tiers', to_jsonb(private.current_tiers()),
    'capabilities', to_jsonb(private.current_capabilities()),
    'lead_committee_ids', to_jsonb(private.lead_committee_ids()),
    'committee_ids', to_jsonb(private.my_committee_ids())
  )
$$;

revoke execute on function public.my_access() from public, anon;
grant execute on function public.my_access() to authenticated;

-- private.* functions: authenticated and service_role only (also the schema default).
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
