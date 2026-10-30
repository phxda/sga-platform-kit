-- =====================================================================================
-- Task 3.9: the communications log (ARCHITECTURE.md 6.4 and 7).
--
--   1. log_communication(p jsonb): a communication with its participants, commitments,
--      follow-up task and links, in one transaction.
--   2. add_communication_response(p jsonb): a response received, and (optionally) the move
--      from "awaiting response" to the responded status, in one transaction.
--   3. filter_communications(p_filters, p_extra, p_custom): the communications that match
--      the shared filters (section 7's "Communications" column), the list-specific status
--      and channel lists, a text search and custom field filters.
--
-- Both writers are security invoker: row security decides who may log (log_records) and
-- who may add to a communication (can_edit_communication), exactly as for direct inserts;
-- the closure rule (SG002) holds on every route.
--
-- log_communication payload (keys other than the first four are optional):
--   { "contact_id", "channel_id", "subject", "summary", "status_id",
--     "occurred_on": "YYYY-MM-DD", "occurred_time": "HH:MM"   -- SGA's time zone; both or neither
--     "responsible_member_id", "questions_raised", "source_url", "outcome", "closure_notes",
--     "custom_fields": {}, "participants": [member uuid],
--     "commitments": [{ "party": "sga"|"external", "description", "due_date"? }],
--     "follow_up": { "title"?, "due_date" }   -- a task for the responsible member
--     "links": [{ "type", "id" }] }
-- =====================================================================================

create function public.log_communication(p jsonb)
returns table (id uuid, ref text, task_id uuid)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_ref text;
  v_task uuid;
  v_responsible uuid;
  v_subject text;
  v_occurred timestamptz;
  v_day text := nullif(btrim(coalesce(p->>'occurred_on', '')), '');
  v_time text := nullif(btrim(coalesce(p->>'occurred_time', '')), '');
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'Communication details are required' using errcode = '22023';
  end if;

  v_subject := btrim(coalesce(p->>'subject', ''));
  v_responsible := coalesce(nullif(p->>'responsible_member_id', '')::uuid, private.current_member_id());
  if v_day is not null then
    v_occurred := ((v_day || ' ' || coalesce(v_time, '12:00'))::timestamp) at time zone private.app_time_zone();
  end if;

  insert into public.communications (
    occurred_at, responsible_member_id, contact_id, channel_id, subject, summary, status_id,
    questions_raised, source_url, outcome, closure_notes, custom_fields
  )
  values (
    coalesce(v_occurred, now()),
    v_responsible,
    (p->>'contact_id')::uuid,
    (p->>'channel_id')::uuid,
    v_subject,
    p->>'summary',
    (p->>'status_id')::uuid,
    nullif(btrim(coalesce(p->>'questions_raised', '')), ''),
    nullif(btrim(coalesce(p->>'source_url', '')), ''),
    nullif(btrim(coalesce(p->>'outcome', '')), ''),
    nullif(btrim(coalesce(p->>'closure_notes', '')), ''),
    case when jsonb_typeof(p->'custom_fields') = 'object' then p->'custom_fields' else '{}'::jsonb end
  )
  returning communications.id, communications.ref into v_id, v_ref;

  if jsonb_typeof(p->'participants') = 'array' then
    insert into public.communication_participants (communication_id, member_id)
    select distinct v_id, e.value::uuid
    from jsonb_array_elements_text(p->'participants') e;
  end if;

  if jsonb_typeof(p->'commitments') = 'array' then
    insert into public.communication_commitments (communication_id, party, description, due_date)
    select v_id,
           (e.c->>'party')::public.commitment_party,
           btrim(coalesce(e.c->>'description', '')),
           nullif(e.c->>'due_date', '')::date
    from jsonb_array_elements(p->'commitments') as e(c);
  end if;

  if jsonb_typeof(p->'follow_up') = 'object' then
    insert into public.tasks (title, owner_id, due_date, communication_id)
    values (
      coalesce(nullif(btrim(coalesce(p->'follow_up'->>'title', '')), ''), 'Follow up: ' || left(v_subject, 180)),
      v_responsible,
      (p->'follow_up'->>'due_date')::date,
      v_id
    )
    returning tasks.id into v_task;
  end if;

  if jsonb_typeof(p->'links') = 'array' then
    insert into public.record_links (a_type, a_id, b_type, b_id)
    select distinct 'communication'::public.record_type, v_id,
           (e.l->>'type')::public.record_type, (e.l->>'id')::uuid
    from jsonb_array_elements(p->'links') as e(l)
    where not ((e.l->>'type') = 'communication' and (e.l->>'id')::uuid = v_id);
  end if;

  return query select v_id, v_ref, v_task;
end
$$;

revoke execute on function public.log_communication(jsonb) from public, anon;
grant execute on function public.log_communication(jsonb) to authenticated;


-- A response received: who, what, when. With "mark_responded" a communication still
-- awaiting a response moves to the responded status (the first non-archived one).
-- { "communication_id", "summary", "received_at"?, "responder_contact_id"?,
--   "responder_name"?, "mark_responded"? }
create function public.add_communication_response(p jsonb)
returns table (id uuid, status_changed boolean)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_comm uuid := (p->>'communication_id')::uuid;
  v_id uuid;
  v_changed boolean := false;
  v_current public.comm_status_kind;
  v_responded uuid;
begin
  if jsonb_typeof(p) is distinct from 'object' or v_comm is null then
    raise exception 'Response details are required' using errcode = '22023';
  end if;

  select s.kind into v_current
  from public.communications c
  join public.communication_statuses s on s.id = c.status_id
  where c.id = v_comm;
  if not found then
    raise exception 'That communication wasn''t found.' using errcode = 'P0002', hint = 'show';
  end if;

  insert into public.communication_responses (
    communication_id, received_at, responder_contact_id, responder_name, summary
  )
  values (
    v_comm,
    coalesce(nullif(p->>'received_at', '')::timestamptz, now()),
    nullif(p->>'responder_contact_id', '')::uuid,
    nullif(btrim(coalesce(p->>'responder_name', '')), ''),
    btrim(coalesce(p->>'summary', ''))
  )
  returning communication_responses.id into v_id;

  if coalesce((p->>'mark_responded')::boolean, false) and v_current = 'awaiting_response' then
    select s.id into v_responded
    from public.communication_statuses s
    where s.kind = 'responded' and not s.is_archived
    order by s.sort_order, s.label
    limit 1;
    if v_responded is not null then
      update public.communications set status_id = v_responded where communications.id = v_comm;
      v_changed := true;
    end if;
  end if;

  return query select v_id, v_changed;
end
$$;

revoke execute on function public.add_communication_response(jsonb) from public, anon;
grant execute on function public.add_communication_response(jsonb) to authenticated;


-- -------------------------------------------------------------------------------------
-- filter_communications
-- -------------------------------------------------------------------------------------

-- p_extra: { "status": [comm status uuid], "channel": [channel uuid], "q": text }. Section 7:
--   date range  occurred in the period (SGA's calendar days)
--   committee   linked to an initiative of the committee, or the responsible member was
--               affiliated with it when it happened
--   member      the responsible member or a participant
--   department  the communication's department, or linked to the department
--   stakeholder the communication's contact, or linked to the contact
-- Status and outcome of the shared filters do not apply to communications.
create function public.filter_communications(
  p_filters jsonb default '{}'::jsonb,
  p_extra jsonb default '{}'::jsonb,
  p_custom jsonb default '{}'::jsonb
)
returns setof public.communications
language plpgsql stable
set search_path = ''
as $$
declare
  f private.filters := private.parse_filters(p_filters);
  v_status uuid[] := private.filter_ids(p_extra, 'status');
  v_channel uuid[] := private.filter_ids(p_extra, 'channel');
  v_q text := nullif(btrim(coalesce(p_extra ->> 'q', '')), '');
begin
  return query
  select c.*
  from public.communications c
  where
    private.local_date(c.occurred_at) between f.period_from and f.period_to
    and (cardinality(v_status) = 0 or c.status_id = any (v_status))
    and (cardinality(v_channel) = 0 or c.channel_id = any (v_channel))
    and (v_q is null
      or c.ref ilike '%' || v_q || '%'
      or c.subject ilike '%' || v_q || '%'
      or c.summary ilike '%' || v_q || '%')
    and (cardinality(f.committee) = 0
      or exists (
        select 1
        from public.record_links_both l
        join public.initiative_committees ic on ic.initiative_id = l.linked_id
        where l.record_type = 'communication' and l.record_id = c.id and l.linked_type = 'initiative'
          and ic.committee_id = any (f.committee))
      or exists (
        select 1 from public.member_affiliations ma
        where ma.member_id = c.responsible_member_id and ma.committee_id = any (f.committee)
          and ma.starts_at <= c.occurred_at and (ma.ends_at is null or ma.ends_at > c.occurred_at)))
    and (cardinality(f.member) = 0
      or c.responsible_member_id = any (f.member)
      or exists (
        select 1 from public.communication_participants cp
        where cp.communication_id = c.id and cp.member_id = any (f.member)))
    and (cardinality(f.department) = 0
      or c.department_id = any (f.department)
      or exists (
        select 1 from public.record_links_both l
        where l.record_type = 'communication' and l.record_id = c.id
          and l.linked_type = 'department' and l.linked_id = any (f.department)))
    and (cardinality(f.contact) = 0
      or c.contact_id = any (f.contact)
      or exists (
        select 1 from public.record_links_both l
        where l.record_type = 'communication' and l.record_id = c.id
          and l.linked_type = 'contact' and l.linked_id = any (f.contact)))
    and public.custom_fields_match(c.custom_fields, p_custom);
end
$$;

revoke execute on function public.filter_communications(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.filter_communications(jsonb, jsonb, jsonb) to authenticated;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
