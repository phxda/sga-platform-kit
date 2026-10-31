-- =====================================================================================
-- Task 3.12: the "Before you reach out" brief.
--
-- public.outreach_brief(contact, department) answers, in one round trip, what an SGA member
-- should know before contacting a person or a department: who from SGA has talked to them
-- (with their relationship and position labels), what was discussed, the initiatives those
-- conversations touched, the latest response, the commitments still open and who owns the
-- relationship now. Security invoker: row security decides which communications, members
-- and initiatives the caller can see, so the brief never shows more than the pages do.
--
-- Pass exactly one of the two ids. A contact's brief covers communications with that
-- contact (or linked to it); a department's covers communications with the department (or
-- linked to it). Returns null when the record does not exist or the caller cannot see it.
--
-- The lookups use indexes that already exist: communications (contact_id, occurred_at desc)
-- and (department_id, occurred_at desc); record_links (a_type, a_id, ...) and (b_type,
-- b_id); communication_responses (communication_id, received_at desc);
-- communication_commitments (communication_id); communication_participants (primary key);
-- relationship_owners partial indexes on contact_id and department_id.
-- =====================================================================================

create function public.outreach_brief(
  p_contact_id uuid default null,
  p_department_id uuid default null
)
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  c_scan constant int := 200;
  v_kind public.record_type;
  v_id uuid;
  v_dep uuid;
  v_subject jsonb;
  v_ids uuid[];
  v_total int;
  v_last timestamptz;
  v_members jsonb;
  v_topics jsonb;
  v_initiatives jsonb;
  v_initiative_total int;
  v_response jsonb;
  v_commitments jsonb;
  v_commitment_total int;
  v_owners jsonb;
  v_today date := private.app_today();
begin
  if (p_contact_id is null) = (p_department_id is null) then
    raise exception 'Pass either a contact or a department.' using errcode = '22023';
  end if;

  if p_contact_id is not null then
    v_kind := 'contact';
    v_id := p_contact_id;
    select jsonb_build_object('kind', 'contact', 'id', k.id, 'ref', k.ref, 'name', k.full_name,
                              'title', k.title, 'departmentName', d.name),
           k.department_id
      into v_subject, v_dep
    from public.contacts k
    left join public.departments d on d.id = k.department_id
    where k.id = p_contact_id;
  else
    v_kind := 'department';
    v_id := p_department_id;
    select jsonb_build_object('kind', 'department', 'id', d.id, 'ref', d.ref, 'name', d.name,
                              'title', null, 'departmentName', null),
           d.id
      into v_subject, v_dep
    from public.departments d
    where d.id = p_department_id;
  end if;
  if v_subject is null then
    return null;
  end if;

  -- The communications in scope: the latest c_scan with this contact or department, plus
  -- any linked to it from the other side.
  select coalesce(array_agg(x.id), '{}'), count(*)::int, max(x.occurred_at)
    into v_ids, v_total, v_last
  from (
    (select c.id, c.occurred_at from public.communications c
      where c.contact_id = p_contact_id
      order by c.occurred_at desc limit c_scan)
    union
    (select c.id, c.occurred_at from public.communications c
      where c.department_id = p_department_id
      order by c.occurred_at desc limit c_scan)
    union
    (select c.id, c.occurred_at
      from public.record_links_both l
      join public.communications c on c.id = l.linked_id
      where l.record_type = v_kind and l.record_id = v_id and l.linked_type = 'communication')
  ) x;

  -- SGA members who took part (responsible member or participant), most recent first, each
  -- with the labels that explain why they are the person to ask: the relationship roles
  -- they hold here (also through the department), then their current positions.
  select coalesce(jsonb_agg(jsonb_build_object(
           'memberId', t.member_id,
           'name', m.display_name,
           'communicationCount', t.n,
           'lastAt', t.last_at,
           'roles', (
             select coalesce(jsonb_agg(r.label order by r.ord, r.label), '[]'::jsonb)
             from (
               select distinct ro.role_label as label, 0 as ord
               from public.relationship_owners ro
               where ro.member_id = t.member_id and ro.ended_at is null
                 and (ro.contact_id = p_contact_id or ro.department_id = v_dep)
               union
               select distinct d.label, 1
               from public.member_position_details d
               where d.member_id = t.member_id and d.is_current
             ) r)
         ) order by t.last_at desc, m.display_name), '[]'::jsonb)
    into v_members
  from (
    select p.member_id, count(distinct p.id)::int as n, max(p.occurred_at) as last_at
    from (
      select c.responsible_member_id as member_id, c.id, c.occurred_at
      from public.communications c where c.id = any (v_ids)
      union all
      select cp.member_id, c.id, c.occurred_at
      from public.communication_participants cp
      join public.communications c on c.id = cp.communication_id
      where c.id = any (v_ids)
    ) p
    group by p.member_id
    order by max(p.occurred_at) desc
    limit 8
  ) t
  join public.members m on m.id = t.member_id;

  -- What was discussed: the latest distinct subjects, with how often each came up.
  select coalesce(jsonb_agg(jsonb_build_object(
           'ref', s.ref, 'subject', s.subject, 'occurredAt', s.occurred_at, 'count', s.n)
           order by s.occurred_at desc), '[]'::jsonb)
    into v_topics
  from (
    select d.ref, d.subject, d.occurred_at, d.n
    from (
      select distinct on (lower(c.subject)) c.ref, c.subject, c.occurred_at,
             count(*) over (partition by lower(c.subject))::int as n
      from public.communications c
      where c.id = any (v_ids)
      order by lower(c.subject), c.occurred_at desc
    ) d
    order by d.occurred_at desc
    limit 5
  ) s;

  -- Initiatives linked to the record itself or to one of its communications.
  with linked as (
    select l.linked_id as initiative_id
    from public.record_links_both l
    where l.record_type = v_kind and l.record_id = v_id and l.linked_type = 'initiative'
    union
    select l.linked_id
    from public.record_links_both l
    where l.record_type = 'communication' and l.record_id = any (v_ids) and l.linked_type = 'initiative'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'ref', i.ref, 'title', i.title,
           'statusLabel', s.label, 'statusKind', s.kind) order by i.updated_at desc, i.ref)
           filter (where r.rn <= 5), '[]'::jsonb),
         count(*)::int
    into v_initiatives, v_initiative_total
  from (select l.initiative_id, row_number() over (order by i2.updated_at desc, i2.ref) as rn
        from linked l join public.initiatives i2 on i2.id = l.initiative_id) r
  join public.initiatives i on i.id = r.initiative_id
  join public.initiative_statuses s on s.id = i.status_id;

  -- The latest response on any of those communications.
  select jsonb_build_object(
           'summary', r.summary,
           'receivedAt', r.received_at,
           'responder', coalesce(k.full_name, r.responder_name),
           'communicationRef', c.ref,
           'subject', c.subject)
    into v_response
  from public.communication_responses r
  join public.communications c on c.id = r.communication_id
  left join public.contacts k on k.id = r.responder_contact_id
  where r.communication_id = any (v_ids)
  order by r.received_at desc
  limit 1;

  -- Commitments by either party that are still open, soonest due first.
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', q.id, 'party', q.party, 'description', q.description, 'dueDate', q.due_date,
           'overdue', q.due_date is not null and q.due_date < v_today,
           'communicationRef', q.ref) order by q.due_date nulls last, q.created_at)
           filter (where q.rn <= 5), '[]'::jsonb),
         count(*)::int
    into v_commitments, v_commitment_total
  from (
    select cc.id, cc.party, cc.description, cc.due_date, cc.created_at, c.ref,
           row_number() over (order by cc.due_date nulls last, cc.created_at) as rn
    from public.communication_commitments cc
    join public.communications c on c.id = cc.communication_id
    where cc.communication_id = any (v_ids) and cc.status = 'open'
  ) q;

  -- The current relationship owners (a contact also has its department's).
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', ro.id, 'memberId', ro.member_id, 'name', m.display_name,
           'roleLabel', ro.role_label, 'assignedAt', ro.assigned_at,
           'inherited', p_contact_id is not null and ro.contact_id is null)
           order by (ro.contact_id is null), ro.assigned_at), '[]'::jsonb)
    into v_owners
  from public.relationship_owners ro
  join public.members m on m.id = ro.member_id
  where ro.ended_at is null
    and (ro.contact_id = p_contact_id or ro.department_id = v_dep);

  return jsonb_build_object(
    'subject', v_subject,
    'communicationCount', v_total,
    'lastInteractionAt', v_last,
    'members', v_members,
    'topics', v_topics,
    'initiatives', v_initiatives,
    'initiativeTotal', coalesce(v_initiative_total, 0),
    'latestResponse', v_response,
    'commitments', v_commitments,
    'commitmentTotal', coalesce(v_commitment_total, 0),
    'owners', v_owners);
end
$$;

revoke execute on function public.outreach_brief(uuid, uuid) from public, anon;
grant execute on function public.outreach_brief(uuid, uuid) to authenticated;
