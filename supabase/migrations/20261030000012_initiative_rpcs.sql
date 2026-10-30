-- =====================================================================================
-- Task 3.6: initiative create, edit and abandon (ARCHITECTURE.md 6.4).
--   1. create_initiative(p jsonb): the initiative, its lead and its supporters, one transaction.
--   2. update_initiative(p jsonb): the initiative and its owners, one transaction.
--   3. abandon_initiative(p_initiative_id, p_outcome_id, p_reason): "delete" (D7). Marks the
--      initiative Abandoned / Discontinued with an outcome and the reason; never deletes.
--
-- Create and update are security invoker: row security and the abandon / originator guard
-- decide, exactly as for a direct insert or update. Abandon is security definer so the rule
-- is one sentence (can_abandon_initiative) rather than "whoever can also edit"; the guard
-- trigger still runs because it decides by the session's JWT.
--
-- Owner payloads: { "kind": "member" | "committee", "id": "<uuid>" }.
-- =====================================================================================


-- Owners from a payload: lead, co_leads (further leads) and supporters, as rows.
create function private.initiative_owner_rows(p jsonb)
returns table (role public.owner_role, member_id uuid, committee_id uuid)
language sql stable
set search_path = ''
as $$
  select r.role, r.member_id, r.committee_id
  from (
    select 'lead'::public.owner_role as role, 0 as ord, p->'lead' as o
    where jsonb_typeof(p->'lead') = 'object'
    union all
    select 'lead'::public.owner_role, 1, e.o
    from jsonb_array_elements(case when jsonb_typeof(p->'co_leads') = 'array' then p->'co_leads' else '[]'::jsonb end) as e(o)
    union all
    select 'supporter'::public.owner_role, 2, e.o
    from jsonb_array_elements(case when jsonb_typeof(p->'supporters') = 'array' then p->'supporters' else '[]'::jsonb end) as e(o)
  ) x
  cross join lateral (
    select x.role,
           case when x.o->>'kind' = 'member' then (x.o->>'id')::uuid end as member_id,
           case when x.o->>'kind' = 'committee' then (x.o->>'id')::uuid end as committee_id
  ) r
$$;


-- -------------------------------------------------------------------------------------
-- 1. create_initiative
-- -------------------------------------------------------------------------------------

create function public.create_initiative(p jsonb)
returns table (id uuid, ref text)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_ref text;
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'Initiative details are required' using errcode = '22023';
  end if;
  if jsonb_typeof(p->'lead') is distinct from 'object' then
    raise exception 'Choose who is leading this initiative.' using errcode = '22023', hint = 'show';
  end if;

  insert into public.initiatives (
    title, description, originating_member_id, category_id, status_id,
    start_date, target_date, notes, custom_fields
  )
  values (
    p->>'title',
    p->>'description',
    coalesce((p->>'originating_member_id')::uuid, private.current_member_id()),
    (p->>'category_id')::uuid,
    (p->>'status_id')::uuid,
    nullif(p->>'start_date', '')::date,
    (p->>'target_date')::date,
    nullif(btrim(coalesce(p->>'notes', '')), ''),
    case when jsonb_typeof(p->'custom_fields') = 'object' then p->'custom_fields' else '{}'::jsonb end
  )
  returning initiatives.id, initiatives.ref into v_id, v_ref;

  insert into public.initiative_owners (initiative_id, role, member_id, committee_id)
  select v_id, o.role, o.member_id, o.committee_id from private.initiative_owner_rows(p) o;

  id := v_id;
  ref := v_ref;
  return next;
end
$$;


-- -------------------------------------------------------------------------------------
-- 2. update_initiative
-- -------------------------------------------------------------------------------------

-- Only the keys present in the payload change. Owners are replaced as a set when "lead" is
-- present: owners not listed are removed, new ones added, and a member or committee moved
-- between lead and supporter keeps its row.
create function public.update_initiative(p jsonb)
returns table (id uuid, ref text)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id uuid := (p->>'id')::uuid;
  v_ref text;
begin
  if jsonb_typeof(p) is distinct from 'object' or v_id is null then
    raise exception 'Initiative details are required' using errcode = '22023';
  end if;

  update public.initiatives i
  set title = case when p ? 'title' then p->>'title' else i.title end,
      description = case when p ? 'description' then p->>'description' else i.description end,
      originating_member_id = case when p ? 'originating_member_id' then (p->>'originating_member_id')::uuid else i.originating_member_id end,
      category_id = case when p ? 'category_id' then (p->>'category_id')::uuid else i.category_id end,
      status_id = case when p ? 'status_id' then (p->>'status_id')::uuid else i.status_id end,
      start_date = case when p ? 'start_date' then nullif(p->>'start_date', '')::date else i.start_date end,
      target_date = case when p ? 'target_date' then (p->>'target_date')::date else i.target_date end,
      notes = case when p ? 'notes' then nullif(btrim(coalesce(p->>'notes', '')), '') else i.notes end,
      outcome_id = case when p ? 'outcome_id' then (p->>'outcome_id')::uuid else i.outcome_id end,
      outcome_explanation = case when p ? 'outcome_explanation' then nullif(btrim(coalesce(p->>'outcome_explanation', '')), '') else i.outcome_explanation end,
      custom_fields = case when jsonb_typeof(p->'custom_fields') = 'object' then p->'custom_fields' else i.custom_fields end
  where i.id = v_id
  returning i.ref into v_ref;

  if v_ref is null then
    raise exception 'That initiative wasn''t found, or you can''t edit it.'
      using errcode = 'P0002', hint = 'show';
  end if;

  if jsonb_typeof(p->'lead') = 'object' then
    delete from public.initiative_owners o
    where o.initiative_id = v_id
      and not exists (
        select 1 from private.initiative_owner_rows(p) d
        where d.member_id is not distinct from o.member_id
          and d.committee_id is not distinct from o.committee_id
      );

    update public.initiative_owners o
    set role = d.role
    from private.initiative_owner_rows(p) d
    where o.initiative_id = v_id
      and d.member_id is not distinct from o.member_id
      and d.committee_id is not distinct from o.committee_id
      and o.role <> d.role;

    insert into public.initiative_owners (initiative_id, role, member_id, committee_id)
    select v_id, d.role, d.member_id, d.committee_id
    from private.initiative_owner_rows(p) d
    where not exists (
      select 1 from public.initiative_owners o
      where o.initiative_id = v_id
        and d.member_id is not distinct from o.member_id
        and d.committee_id is not distinct from o.committee_id
    );
  end if;

  id := v_id;
  ref := v_ref;
  return next;
end
$$;


-- -------------------------------------------------------------------------------------
-- 3. abandon_initiative (D7)
-- -------------------------------------------------------------------------------------

create function public.abandon_initiative(p_initiative_id uuid, p_outcome_id uuid, p_reason text)
returns table (id uuid, ref text)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_status uuid;
  v_ref text;
  v_kind public.status_kind;
begin
  if not private.can_abandon_initiative(p_initiative_id) then
    raise exception 'Only the person who started this initiative, or SGA leadership, can abandon it'
      using errcode = 'SG008', hint = 'abandon_not_allowed';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Say briefly why this initiative is being abandoned.' using errcode = '22023', hint = 'show';
  end if;
  if p_outcome_id is null then
    raise exception 'Choose an outcome.' using errcode = '22023', hint = 'show';
  end if;

  select private.initiative_status_kind(i.status_id) into v_kind
  from public.initiatives i where i.id = p_initiative_id;
  if v_kind = 'discontinued' then
    raise exception 'This initiative is already abandoned.' using errcode = '22023', hint = 'show';
  end if;
  if v_kind = 'done' then
    raise exception 'Completed initiatives can''t be abandoned.' using errcode = '22023', hint = 'show';
  end if;

  select s.id into v_status
  from public.initiative_statuses s
  where s.kind = 'discontinued' and not s.is_archived
  order by s.sort_order, s.label
  limit 1;
  if v_status is null then
    raise exception 'There is no Abandoned status to move this initiative to. Ask an administrator.'
      using errcode = '22023', hint = 'show';
  end if;

  update public.initiatives i
  set status_id = v_status,
      outcome_id = p_outcome_id,
      outcome_explanation = btrim(p_reason)
  where i.id = p_initiative_id
  returning i.ref into v_ref;

  if v_ref is null then
    raise exception 'That initiative wasn''t found.' using errcode = 'P0002', hint = 'show';
  end if;

  return query select p_initiative_id, v_ref;
end
$$;

revoke execute on function public.create_initiative(jsonb) from public, anon;
revoke execute on function public.update_initiative(jsonb) from public, anon;
revoke execute on function public.abandon_initiative(uuid, uuid, text) from public, anon;
grant execute on function public.create_initiative(jsonb) to authenticated;
grant execute on function public.update_initiative(jsonb) to authenticated;
grant execute on function public.abandon_initiative(uuid, uuid, text) to authenticated;
