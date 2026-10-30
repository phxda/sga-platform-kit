-- =====================================================================================
-- Task 3.8: the shared filter contract in SQL, applied to initiative lists
-- (ARCHITECTURE.md section 7).
--
--   1. public.default_period(): the default date range (the term containing today, else the
--      most recently ended term, else the last 120 days).
--   2. private.parse_filters(p jsonb): the filters object (keys from, to, committee, member,
--      status, outcome, department, contact) as typed values, parsed once. Task 6.1's metric
--      functions use it too, so a filter means the same thing everywhere.
--   3. public.filter_initiatives(p_filters, p_scope, p_custom): the initiatives that match
--      the shared filters, an initiative view scope and custom field filters. Security
--      invoker: row security decides which initiatives the caller sees at all.
--
-- Scopes (the Initiatives views, section 7):
--   all         every initiative
--   led         the caller is a member lead
--   involving   the caller started it, is a member owner, is affiliated with an owner
--               committee, or owns a task on it
--   committee   it belongs to a committee the caller leads (initiative_committees)
-- =====================================================================================

create function public.default_period()
returns table (period_from date, period_to date)
language plpgsql stable
set search_path = ''
as $$
declare
  v_today date := private.app_today();
  v_from date;
  v_to date;
begin
  select t.starts_on, t.ends_on into v_from, v_to
  from public.terms t
  where v_today between t.starts_on and t.ends_on
  order by t.starts_on desc
  limit 1;
  if v_from is null then
    select t.starts_on, t.ends_on into v_from, v_to
    from public.terms t
    where t.ends_on < v_today
    order by t.ends_on desc
    limit 1;
  end if;
  if v_from is null then
    v_from := v_today - 120;
    v_to := v_today;
  end if;
  return query select v_from, v_to;
end
$$;

revoke execute on function public.default_period() from public, anon;
grant execute on function public.default_period() to authenticated;


create type private.filters as (
  period_from date,
  period_to date,
  committee uuid[],
  member uuid[],
  status uuid[],
  outcome uuid[],
  department uuid[],
  contact uuid[]
);

-- A list of ids under one key; anything that is not an array of uuids counts as no constraint.
create function private.filter_ids(p jsonb, p_key text)
returns uuid[]
language sql immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p -> p_key) = 'array'
      then coalesce(array(select e.value::uuid from jsonb_array_elements_text(p -> p_key) e
        where e.value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'), '{}'::uuid[])
    else '{}'::uuid[]
  end
$$;

-- The shared filters as typed values. A missing from or to takes the default period.
create function private.parse_filters(p jsonb)
returns private.filters
language plpgsql stable
set search_path = ''
as $$
declare
  f private.filters;
  v_default record;
begin
  p := case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end;
  f.period_from := nullif(p ->> 'from', '')::date;
  f.period_to := nullif(p ->> 'to', '')::date;
  if f.period_from is null or f.period_to is null then
    select * into v_default from public.default_period();
    f.period_from := coalesce(f.period_from, v_default.period_from);
    f.period_to := coalesce(f.period_to, v_default.period_to);
  end if;
  f.committee := private.filter_ids(p, 'committee');
  f.member := private.filter_ids(p, 'member');
  f.status := private.filter_ids(p, 'status');
  f.outcome := private.filter_ids(p, 'outcome');
  f.department := private.filter_ids(p, 'department');
  f.contact := private.filter_ids(p, 'contact');
  return f;
end
$$;


create function public.filter_initiatives(
  p_filters jsonb default '{}'::jsonb,
  p_scope text default 'all',
  p_custom jsonb default '{}'::jsonb
)
returns setof public.initiatives
language plpgsql stable
set search_path = ''
as $$
declare
  f private.filters := private.parse_filters(p_filters);
  v_me uuid := private.current_member_id();
begin
  if p_scope is null or p_scope not in ('all', 'led', 'involving', 'committee') then
    raise exception 'Choose led, involving, committee or all.' using errcode = '22023';
  end if;
  return query
  select i.*
  from public.initiatives i
  where
    -- Date range: active in the period (created on or before the end, not closed before the start).
    private.local_date(i.created_at) <= f.period_to
    and (i.closed_at is null or private.local_date(i.closed_at) >= f.period_from)
    and (cardinality(f.status) = 0 or i.status_id = any (f.status))
    and (cardinality(f.outcome) = 0 or i.outcome_id = any (f.outcome))
    and (cardinality(f.committee) = 0 or exists (
      select 1 from public.initiative_committees ic
      where ic.initiative_id = i.id and ic.committee_id = any (f.committee)))
    and (cardinality(f.member) = 0
      or i.originating_member_id = any (f.member)
      or exists (select 1 from public.initiative_owners o
        where o.initiative_id = i.id and o.member_id = any (f.member)))
    -- Department: linked to it, to a contact in it, or to a communication whose department it is.
    and (cardinality(f.department) = 0 or exists (
      select 1 from public.record_links_both l
      where l.record_type = 'initiative' and l.record_id = i.id
        and ((l.linked_type = 'department' and l.linked_id = any (f.department))
          or (l.linked_type = 'contact' and l.linked_id in (
                select c.id from public.contacts c where c.department_id = any (f.department)))
          or (l.linked_type = 'communication' and l.linked_id in (
                select m.id from public.communications m where m.department_id = any (f.department))))))
    -- Stakeholder: linked to the contact, or to a communication whose contact it is.
    and (cardinality(f.contact) = 0 or exists (
      select 1 from public.record_links_both l
      where l.record_type = 'initiative' and l.record_id = i.id
        and ((l.linked_type = 'contact' and l.linked_id = any (f.contact))
          or (l.linked_type = 'communication' and l.linked_id in (
                select m.id from public.communications m where m.contact_id = any (f.contact))))))
    and public.custom_fields_match(i.custom_fields, p_custom)
    and case p_scope
      when 'led' then exists (
        select 1 from public.initiative_owners o
        where o.initiative_id = i.id and o.role = 'lead' and o.member_id = v_me)
      when 'involving' then
        i.originating_member_id = v_me
        or exists (select 1 from public.initiative_owners o
          where o.initiative_id = i.id
            and (o.member_id = v_me or o.committee_id = any (private.my_committee_ids())))
        or exists (select 1 from public.tasks t where t.initiative_id = i.id and t.owner_id = v_me)
      when 'committee' then exists (
        select 1 from public.initiative_committees ic
        where ic.initiative_id = i.id and ic.committee_id = any (private.lead_committee_ids()))
      else true
    end;
end
$$;

revoke execute on function public.filter_initiatives(jsonb, text, jsonb) from public, anon;
grant execute on function public.filter_initiatives(jsonb, text, jsonb) to authenticated;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
