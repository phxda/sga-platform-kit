-- =====================================================================================
-- Task 6.2: the records behind a metric, as rows a list can select from.
--
-- A dashboard card or chart segment opens a list with `metric=<key>` (and `group=<id>` for
-- a grouped metric). The list must show exactly the records the metric counts, so its
-- length equals the card's number (ARCHITECTURE.md 7, "Card click-through"). These
-- functions take the metric's IDs from public.metrics (task 6.1) and return the records
-- themselves, so a list keeps its usual columns, embeds, ordering and paging, and no list
-- sends hundreds of IDs through a URL.
--
--   public.metric_initiatives(p_key, p_filters, p_custom, p_group, p_now)  setof initiatives
--   public.metric_blockers(p_filters, p_custom, p_now)                     setof blockers
--   public.metric_communications(p_key, p_filters, p_custom, p_now)        setof communications
--   public.metric_tasks(p_key, p_filters, p_custom, p_now)                 setof tasks
--
-- `blockers_open` counts blockers; as an initiative list it shows their initiatives. All of
-- it is security invoker (like public.metrics), so a list never shows a record the caller
-- cannot read.
-- =====================================================================================

-- Initiatives a metric counts. Scalar keys take no group; grouped keys need one.
create function public.metric_initiatives(
  p_key text,
  p_filters jsonb default '{}'::jsonb,
  p_custom jsonb default '{}'::jsonb,
  p_group text default null,
  p_now timestamptz default now()
)
returns setof public.initiatives
language plpgsql stable
set search_path = ''
as $$
declare
  v_scalar constant text[] := array[
    'initiatives_total', 'initiatives_in_progress', 'initiatives_completed',
    'initiatives_discontinued', 'initiatives_created', 'roadblocks', 'overdue_updates',
    'overdue_updates_escalated', 'unowned', 'blockers_open'];
  v_grouped constant text[] := array[
    'status_distribution', 'kind_distribution', 'outcome_distribution', 'closed_by_kind',
    'by_committee', 'by_category'];
  v_ids uuid[];
begin
  if p_key = any (v_scalar) then
    if p_group is not null then
      raise exception '% has no groups', p_key using errcode = '22023';
    end if;
  elsif p_key = any (v_grouped) then
    if p_group is null then
      raise exception '% needs a group', p_key using errcode = '22023';
    end if;
  else
    raise exception '% is not a metric of initiatives', p_key using errcode = '22023';
  end if;

  select m.ids into v_ids
  from public.metrics(p_filters, p_custom, array[p_key], p_now) m
  where m.group_key is not distinct from p_group;
  v_ids := coalesce(v_ids, '{}');

  if p_key = 'blockers_open' then
    return query
    select i.* from public.initiatives i
    where i.id in (select b.initiative_id from public.blockers b where b.id = any (v_ids));
  else
    return query select i.* from public.initiatives i where i.id = any (v_ids);
  end if;
end
$$;

-- The open blockers `blockers_open` counts (Needs attention's "Unresolved blockers").
create function public.metric_blockers(
  p_filters jsonb default '{}'::jsonb,
  p_custom jsonb default '{}'::jsonb,
  p_now timestamptz default now()
)
returns setof public.blockers
language sql stable
set search_path = ''
as $$
  select b.* from public.blockers b
  where b.id = any (coalesce((
    select m.ids from public.metrics(p_filters, p_custom, array['blockers_open'], p_now) m
    where m.group_key is null), '{}'))
$$;

create function public.metric_communications(
  p_key text,
  p_filters jsonb default '{}'::jsonb,
  p_custom jsonb default '{}'::jsonb,
  p_now timestamptz default now()
)
returns setof public.communications
language plpgsql stable
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if p_key not in ('communications_active', 'communications_pending') then
    raise exception '% is not a metric of communications', p_key using errcode = '22023';
  end if;
  select m.ids into v_ids
  from public.metrics(p_filters, p_custom, array[p_key], p_now) m
  where m.group_key is null;
  return query
  select c.* from public.communications c where c.id = any (coalesce(v_ids, '{}'));
end
$$;

create function public.metric_tasks(
  p_key text,
  p_filters jsonb default '{}'::jsonb,
  p_custom jsonb default '{}'::jsonb,
  p_now timestamptz default now()
)
returns setof public.tasks
language plpgsql stable
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if p_key not in ('followups_overdue', 'followups_overdue_escalated', 'followups_due_soon') then
    raise exception '% is not a metric of tasks', p_key using errcode = '22023';
  end if;
  select m.ids into v_ids
  from public.metrics(p_filters, p_custom, array[p_key], p_now) m
  where m.group_key is null;
  return query select t.* from public.tasks t where t.id = any (coalesce(v_ids, '{}'));
end
$$;

revoke execute on function
  public.metric_initiatives(text, jsonb, jsonb, text, timestamptz),
  public.metric_blockers(jsonb, jsonb, timestamptz),
  public.metric_communications(text, jsonb, jsonb, timestamptz),
  public.metric_tasks(text, jsonb, jsonb, timestamptz)
from public, anon;
grant execute on function
  public.metric_initiatives(text, jsonb, jsonb, text, timestamptz),
  public.metric_blockers(jsonb, jsonb, timestamptz),
  public.metric_communications(text, jsonb, jsonb, timestamptz),
  public.metric_tasks(text, jsonb, jsonb, timestamptz)
to authenticated;
