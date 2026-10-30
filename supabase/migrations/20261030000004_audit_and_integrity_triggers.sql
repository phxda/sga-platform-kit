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
