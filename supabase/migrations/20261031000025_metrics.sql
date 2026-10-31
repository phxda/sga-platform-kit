-- =====================================================================================
-- Task 6.1: the metrics layer (ARCHITECTURE.md section 8). Every dashboard and report
-- number, computed in one place from the shared filter contract (section 7).
--
--   1. public.filter_tasks(p_filters, p_extra): the tasks that match the shared filters
--      (section 7's "Tasks" column), the list RPC behind follow-up cards.
--   2. public.previous_period(p_from, p_to): the period "change vs previous" compares with.
--   3. public.metrics(p_filters, p_custom, p_keys, p_now): the organization-wide numbers
--      (dashboard cards, Needs attention, distributions, organization reports).
--   4. public.dashboard_cards(p_filters, p_custom, p_now): the dashboard's cards with the
--      previous period's value.
--   5. public.senator_report_metrics(p_member, ...) and public.committee_report_metrics(
--      p_committee, ...): the Senator and committee reports (D4).
--
-- Every metric is one row (key, group_key, value, ids): the number and the IDs of the
-- records it counts, so a card's count is always the length of the list it opens. Grouped
-- metrics have one row per group (group_key). Initiative metrics start from
-- filter_initiatives, communication metrics from filter_communications and task metrics
-- from filter_tasks, so a metric's records are exactly what the matching list shows for the
-- same filters. All of it is security invoker: row security decides which records are
-- counted at all, so no number reveals a record the caller cannot read.
--
-- p_custom holds custom field filters per entity: {"initiative": {...}, "communication":
-- {...}} (the p_custom of each list RPC). p_now fixes the clock ("today", overdue) for
-- tests and for the previous period; it defaults to now().
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- filter_tasks
-- -------------------------------------------------------------------------------------

-- p_extra: { "status": ["open" | "done" | "cancelled"], "due_from": date, "due_to": date }
-- (due dates inclusive). Section 7:
--   date range  created on or before `to`, not closed before `from`
--   committee   the linked initiative or communication matches the committee (the same
--               definitions as filter_initiatives / filter_communications), or the owner is
--               currently affiliated with it
--   member      the owner
--   department, stakeholder  the linked initiative or communication matches
-- Status and outcome of the shared filters do not apply to tasks.
create function public.filter_tasks(
  p_filters jsonb default '{}'::jsonb,
  p_extra jsonb default '{}'::jsonb
)
returns setof public.tasks
language plpgsql stable
set search_path = ''
as $$
declare
  f private.filters := private.parse_filters(p_filters);
  -- Any date: the linked record only has to match the other dimension.
  v_any constant jsonb := '{"from": "-infinity", "to": "infinity"}';
  v_status public.task_status[] := '{}';
  v_due_from date;
  v_due_to date;
  v_ini_committee uuid[] := '{}';
  v_com_committee uuid[] := '{}';
  v_ini_department uuid[] := '{}';
  v_com_department uuid[] := '{}';
  v_ini_contact uuid[] := '{}';
  v_com_contact uuid[] := '{}';
begin
  p_extra := case when jsonb_typeof(p_extra) = 'object' then p_extra else '{}'::jsonb end;
  if jsonb_typeof(p_extra -> 'status') = 'array' then
    v_status := array(
      select e.value::public.task_status
      from jsonb_array_elements_text(p_extra -> 'status') e
      where e.value in ('open', 'done', 'cancelled'));
  end if;
  v_due_from := nullif(p_extra ->> 'due_from', '')::date;
  v_due_to := nullif(p_extra ->> 'due_to', '')::date;

  if cardinality(f.committee) > 0 then
    v_ini_committee := array(select i.id from public.filter_initiatives(
      v_any || jsonb_build_object('committee', to_jsonb(f.committee))) i);
    v_com_committee := array(select c.id from public.filter_communications(
      v_any || jsonb_build_object('committee', to_jsonb(f.committee))) c);
  end if;
  if cardinality(f.department) > 0 then
    v_ini_department := array(select i.id from public.filter_initiatives(
      v_any || jsonb_build_object('department', to_jsonb(f.department))) i);
    v_com_department := array(select c.id from public.filter_communications(
      v_any || jsonb_build_object('department', to_jsonb(f.department))) c);
  end if;
  if cardinality(f.contact) > 0 then
    v_ini_contact := array(select i.id from public.filter_initiatives(
      v_any || jsonb_build_object('contact', to_jsonb(f.contact))) i);
    v_com_contact := array(select c.id from public.filter_communications(
      v_any || jsonb_build_object('contact', to_jsonb(f.contact))) c);
  end if;

  return query
  select t.*
  from public.tasks t
  where
    private.local_date(t.created_at) <= f.period_to
    and (t.closed_at is null or private.local_date(t.closed_at) >= f.period_from)
    and (cardinality(v_status) = 0 or t.status = any (v_status))
    and (v_due_from is null or t.due_date >= v_due_from)
    and (v_due_to is null or t.due_date <= v_due_to)
    and (cardinality(f.member) = 0 or t.owner_id = any (f.member))
    and (cardinality(f.committee) = 0
      or t.initiative_id = any (v_ini_committee)
      or t.communication_id = any (v_com_committee)
      or exists (
        select 1 from public.member_affiliations ma
        where ma.member_id = t.owner_id and ma.committee_id = any (f.committee)
          and ma.starts_at <= now() and (ma.ends_at is null or ma.ends_at > now())))
    and (cardinality(f.department) = 0
      or t.initiative_id = any (v_ini_department)
      or t.communication_id = any (v_com_department))
    and (cardinality(f.contact) = 0
      or t.initiative_id = any (v_ini_contact)
      or t.communication_id = any (v_com_contact));
end
$$;

revoke execute on function public.filter_tasks(jsonb, jsonb) from public, anon;
grant execute on function public.filter_tasks(jsonb, jsonb) to authenticated;


-- -------------------------------------------------------------------------------------
-- previous_period
-- -------------------------------------------------------------------------------------

-- Section 7: the previous term when the period is exactly a term (and an earlier term
-- exists); otherwise the same number of days ending the day before `from`.
create function public.previous_period(p_from date, p_to date)
returns table (period_from date, period_to date)
language plpgsql stable
set search_path = ''
as $$
declare
  v_from date;
  v_to date;
begin
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'A period needs a start on or before its end.' using errcode = '22023';
  end if;
  if exists (select 1 from public.terms t where t.starts_on = p_from and t.ends_on = p_to) then
    select t.starts_on, t.ends_on into v_from, v_to
    from public.terms t
    where t.ends_on < p_from
    order by t.ends_on desc, t.starts_on desc
    limit 1;
  end if;
  if v_from is null then
    v_to := p_from - 1;
    v_from := v_to - (p_to - p_from);
  end if;
  return query select v_from, v_to;
end
$$;

revoke execute on function public.previous_period(date, date) from public, anon;
grant execute on function public.previous_period(date, date) to authenticated;


-- -------------------------------------------------------------------------------------
-- Helpers
-- -------------------------------------------------------------------------------------

-- Whether a metric was asked for (null = every metric).
create function private.metric_wanted(p_keys text[], p_key text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select p_keys is null or p_key = any (p_keys)
$$;

-- The filters object with its period resolved, so nested list calls agree on the dates.
create function private.metric_filters(p_filters jsonb, p_from date, p_to date)
returns jsonb
language sql stable
set search_path = ''
as $$
  select (case when jsonb_typeof(p_filters) = 'object' then p_filters else '{}'::jsonb end)
    || jsonb_build_object('from', p_from, 'to', p_to)
$$;

-- The same filters for any date ("now" metrics and "matches the other dimensions").
create function private.metric_any_date(p_filters jsonb)
returns jsonb
language sql immutable
set search_path = ''
as $$
  select (case when jsonb_typeof(p_filters) = 'object' then p_filters else '{}'::jsonb end)
    || '{"from": "-infinity", "to": "infinity"}'::jsonb
$$;

-- An initiative's reminder period: run_reminders (5.2) names it by last_update_at in UTC.
create function private.initiative_period_key(p_last_update_at timestamptz)
returns text
language sql stable
set search_path = ''
as $$
  select to_char(p_last_update_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
$$;


-- -------------------------------------------------------------------------------------
-- metrics: organization-wide numbers
-- -------------------------------------------------------------------------------------

-- Keys (section 8). Scalars have group_key null; the *_distribution, by_*, closed_by_kind
-- and avg_days_to_close_by_kind keys have one row per group.
--   initiatives_total, initiatives_in_progress, initiatives_completed,
--   initiatives_discontinued, initiatives_created, roadblocks, overdue_updates,
--   overdue_updates_escalated, unowned, blockers_open (blocker ids), avg_days_to_close,
--   avg_days_to_close_by_kind (group: kind), status_distribution (group: status id),
--   kind_distribution (group: kind), outcome_distribution (group: outcome id; closed in P),
--   closed_by_kind (group: kind), by_committee (group: committee id), by_category (group:
--   category id), communications_active, communications_pending, followups_overdue,
--   followups_overdue_escalated, followups_due_soon
create function public.metrics(
  p_filters jsonb default '{}'::jsonb,
  p_custom jsonb default '{}'::jsonb,
  p_keys text[] default null,
  p_now timestamptz default now()
)
returns table (key text, group_key text, value numeric, ids uuid[])
language plpgsql stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  f private.filters := private.parse_filters(p_filters);
  v_filters jsonb := private.metric_filters(p_filters, f.period_from, f.period_to);
  v_today date := private.app_today(p_now);
  v_overdue_days integer;
  v_due_soon_days integer;
  v_ini uuid[] := '{}';
  v_com uuid[] := '{}';
  v_ini_keys constant text[] := array[
    'initiatives_total', 'initiatives_in_progress', 'initiatives_completed',
    'initiatives_discontinued', 'initiatives_created', 'roadblocks', 'overdue_updates',
    'overdue_updates_escalated', 'unowned', 'blockers_open', 'avg_days_to_close',
    'avg_days_to_close_by_kind', 'status_distribution', 'kind_distribution',
    'outcome_distribution', 'closed_by_kind', 'by_committee', 'by_category'];
begin
  select s.overdue_update_days, s.due_soon_days into v_overdue_days, v_due_soon_days
  from public.settings s where s.id;
  v_overdue_days := coalesce(v_overdue_days, 14);
  v_due_soon_days := coalesce(v_due_soon_days, 7);

  -- Initiatives in the period that match the filters: the base of every initiative metric.
  if p_keys is null or p_keys && v_ini_keys then
    v_ini := array(select i.id from public.filter_initiatives(
      v_filters, 'all', coalesce(p_custom -> 'initiative', '{}'::jsonb)) i);
  end if;

  if private.metric_wanted(p_keys, 'initiatives_total') then
    return query select 'initiatives_total', null::text, cardinality(v_ini)::numeric,
      array(select u from unnest(v_ini) u order by u);
  end if;

  if private.metric_wanted(p_keys, 'initiatives_in_progress') then
    return query
    select 'initiatives_in_progress', null::text, count(*)::numeric,
           coalesce(array_agg(i.id order by i.id), '{}')
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini) and s.kind in ('active', 'attention');
  end if;

  if private.metric_wanted(p_keys, 'initiatives_completed') then
    return query
    select 'initiatives_completed', null::text, count(*)::numeric,
           coalesce(array_agg(i.id order by i.id), '{}')
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini) and s.kind = 'done'
      and private.local_date(i.closed_at) between f.period_from and f.period_to;
  end if;

  if private.metric_wanted(p_keys, 'initiatives_discontinued') then
    return query
    select 'initiatives_discontinued', null::text, count(*)::numeric,
           coalesce(array_agg(i.id order by i.id), '{}')
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini) and s.kind = 'discontinued'
      and private.local_date(i.closed_at) between f.period_from and f.period_to;
  end if;

  if private.metric_wanted(p_keys, 'initiatives_created') then
    return query
    select 'initiatives_created', null::text, count(*)::numeric,
           coalesce(array_agg(i.id order by i.id), '{}')
    from public.initiatives i
    where i.id = any (v_ini)
      and private.local_date(i.created_at) between f.period_from and f.period_to;
  end if;

  if private.metric_wanted(p_keys, 'roadblocks') then
    return query
    select 'roadblocks', null::text, count(*)::numeric, coalesce(array_agg(i.id order by i.id), '{}')
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini) and s.kind not in ('done', 'discontinued')
      and (s.kind = 'attention' or exists (
        select 1 from public.blockers b
        where b.initiative_id = i.id and b.resolved_at is null and b.needs_leadership_attention));
  end if;

  if private.metric_wanted(p_keys, 'overdue_updates') then
    return query
    select 'overdue_updates', null::text, count(*)::numeric, coalesce(array_agg(i.id order by i.id), '{}')
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini) and s.kind not in ('done', 'discontinued')
      and private.local_date(i.last_update_at) + v_overdue_days <= v_today;
  end if;

  -- Overdue updates whose current overdue period has escalated (reminder_log, task 5.2).
  if private.metric_wanted(p_keys, 'overdue_updates_escalated') then
    return query
    select 'overdue_updates_escalated', null::text, count(*)::numeric,
           coalesce(array_agg(i.id order by i.id), '{}')
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini) and s.kind not in ('done', 'discontinued')
      and private.local_date(i.last_update_at) + v_overdue_days <= v_today
      and exists (
        select 1 from public.reminder_log r
        where r.kind = 'escalation' and r.subject_type = 'initiative' and r.subject_id = i.id
          and r.period_key = private.initiative_period_key(i.last_update_at));
  end if;

  if private.metric_wanted(p_keys, 'unowned') then
    return query
    select 'unowned', null::text, count(*)::numeric, coalesce(array_agg(i.id order by i.id), '{}')
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini) and s.kind not in ('done', 'discontinued')
      and not exists (
        select 1 from public.initiative_owners o
        left join public.members m on m.id = o.member_id
        where o.initiative_id = i.id and o.role = 'lead'
          and (o.committee_id is not null or m.status = 'active'));
  end if;

  if private.metric_wanted(p_keys, 'blockers_open') then
    return query
    select 'blockers_open', null::text, count(*)::numeric, coalesce(array_agg(b.id order by b.id), '{}')
    from public.blockers b
    where b.initiative_id = any (v_ini) and b.resolved_at is null;
  end if;

  -- Average days from start (or creation) to closing, over initiatives closed in the period.
  if private.metric_wanted(p_keys, 'avg_days_to_close') then
    return query
    select 'avg_days_to_close', null::text,
           round(avg(private.local_date(i.closed_at) - coalesce(i.start_date, private.local_date(i.created_at))), 1),
           coalesce(array_agg(i.id order by i.id), '{}')
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini) and s.kind in ('done', 'discontinued')
      and private.local_date(i.closed_at) between f.period_from and f.period_to;
  end if;

  if private.metric_wanted(p_keys, 'avg_days_to_close_by_kind') then
    return query
    select 'avg_days_to_close_by_kind', s.kind::text,
           round(avg(private.local_date(i.closed_at) - coalesce(i.start_date, private.local_date(i.created_at))), 1),
           array_agg(i.id order by i.id)
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini) and s.kind in ('done', 'discontinued')
      and private.local_date(i.closed_at) between f.period_from and f.period_to
    group by s.kind;
  end if;

  -- Status and outcome distributions (the dashboard's charts, the portfolio report).
  if private.metric_wanted(p_keys, 'status_distribution') then
    return query
    select 'status_distribution', i.status_id::text, count(*)::numeric, array_agg(i.id order by i.id)
    from public.initiatives i
    where i.id = any (v_ini)
    group by i.status_id;
  end if;

  if private.metric_wanted(p_keys, 'kind_distribution') then
    return query
    select 'kind_distribution', s.kind::text, count(*)::numeric, array_agg(i.id order by i.id)
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini)
    group by s.kind;
  end if;

  if private.metric_wanted(p_keys, 'outcome_distribution') then
    return query
    select 'outcome_distribution', i.outcome_id::text, count(*)::numeric, array_agg(i.id order by i.id)
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini) and s.kind in ('done', 'discontinued')
      and private.local_date(i.closed_at) between f.period_from and f.period_to
    group by i.outcome_id;
  end if;

  if private.metric_wanted(p_keys, 'closed_by_kind') then
    return query
    select 'closed_by_kind', s.kind::text, count(*)::numeric, array_agg(i.id order by i.id)
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini) and s.kind in ('done', 'discontinued')
      and private.local_date(i.closed_at) between f.period_from and f.period_to
    group by s.kind;
  end if;

  -- An initiative counts under each committee it belongs to (initiative_committees).
  if private.metric_wanted(p_keys, 'by_committee') then
    return query
    select 'by_committee', ic.committee_id::text, count(*)::numeric,
           array_agg(ic.initiative_id order by ic.initiative_id)
    from (select distinct c.initiative_id, c.committee_id
          from public.initiative_committees c where c.initiative_id = any (v_ini)) ic
    group by ic.committee_id;
  end if;

  if private.metric_wanted(p_keys, 'by_category') then
    return query
    select 'by_category', i.category_id::text, count(*)::numeric, array_agg(i.id order by i.id)
    from public.initiatives i
    where i.id = any (v_ini)
    group by i.category_id;
  end if;

  -- Communications still open: occurred on or before `to`, whenever it started.
  if private.metric_wanted(p_keys, 'communications_active')
     or private.metric_wanted(p_keys, 'communications_pending') then
    v_com := array(
      select c.id
      from public.filter_communications(
             v_filters || jsonb_build_object('from', '-infinity'), '{}'::jsonb,
             coalesce(p_custom -> 'communication', '{}'::jsonb)) c
      join public.communication_statuses s on s.id = c.status_id
      where s.kind <> 'closed');
  end if;

  if private.metric_wanted(p_keys, 'communications_active') then
    return query select 'communications_active', null::text, cardinality(v_com)::numeric,
      array(select u from unnest(v_com) u order by u);
  end if;

  if private.metric_wanted(p_keys, 'communications_pending') then
    return query
    select 'communications_pending', null::text, count(*)::numeric,
           coalesce(array_agg(c.id order by c.id), '{}')
    from public.communications c join public.communication_statuses s on s.id = c.status_id
    where c.id = any (v_com) and s.kind = 'awaiting_response';
  end if;

  -- Follow-ups: open and past due (D6: overdue the day after the due date).
  if private.metric_wanted(p_keys, 'followups_overdue') then
    return query
    select 'followups_overdue', null::text, count(*)::numeric, coalesce(array_agg(t.id order by t.id), '{}')
    from public.filter_tasks(v_filters, jsonb_build_object('status', jsonb_build_array('open'),
                                                           'due_to', v_today - 1)) t;
  end if;

  if private.metric_wanted(p_keys, 'followups_overdue_escalated') then
    return query
    select 'followups_overdue_escalated', null::text, count(*)::numeric,
           coalesce(array_agg(t.id order by t.id), '{}')
    from public.filter_tasks(v_filters, jsonb_build_object('status', jsonb_build_array('open'),
                                                           'due_to', v_today - 1)) t
    where exists (
      select 1 from public.reminder_log r
      where r.kind = 'escalation' and r.subject_type = 'task' and r.subject_id = t.id
        and r.period_key = t.due_date::text);
  end if;

  if private.metric_wanted(p_keys, 'followups_due_soon') then
    return query
    select 'followups_due_soon', null::text, count(*)::numeric, coalesce(array_agg(t.id order by t.id), '{}')
    from public.filter_tasks(v_filters, jsonb_build_object('status', jsonb_build_array('open'),
                                                           'due_from', v_today,
                                                           'due_to', v_today + v_due_soon_days)) t;
  end if;
end
$$;

revoke execute on function public.metrics(jsonb, jsonb, text[], timestamptz) from public, anon;
grant execute on function public.metrics(jsonb, jsonb, text[], timestamptz) to authenticated;


-- -------------------------------------------------------------------------------------
-- dashboard_cards
-- -------------------------------------------------------------------------------------

-- The seven cards (pending responses ride along as the communications card's second
-- number), each with the previous period's value. The previous period is computed with
-- the same definitions, seen from its own last day (or today, if that is earlier); records'
-- statuses and last updates are their current ones, since history is not replayed.
create function public.dashboard_cards(
  p_filters jsonb default '{}'::jsonb,
  p_custom jsonb default '{}'::jsonb,
  p_now timestamptz default now()
)
returns table (key text, value numeric, ids uuid[], previous_value numeric,
               previous_from date, previous_to date)
language plpgsql stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  f private.filters := private.parse_filters(p_filters);
  v_prev_from date;
  v_prev_to date;
  v_prev_now timestamptz;
  v_keys constant text[] := array[
    'initiatives_total', 'initiatives_in_progress', 'initiatives_completed', 'roadblocks',
    'overdue_updates', 'communications_active', 'communications_pending', 'followups_overdue'];
begin
  select p.period_from, p.period_to into v_prev_from, v_prev_to
  from public.previous_period(f.period_from, f.period_to) p;
  v_prev_now := least(p_now,
    ((v_prev_to + 1)::timestamp at time zone private.app_time_zone()) - interval '1 microsecond');

  return query
  select c.key, c.value, c.ids, p.value, v_prev_from, v_prev_to
  from public.metrics(p_filters, p_custom, v_keys, p_now) c
  left join public.metrics(private.metric_filters(p_filters, v_prev_from, v_prev_to), p_custom,
                           v_keys, v_prev_now) p on p.key = c.key
  order by array_position(v_keys, c.key);
end
$$;

revoke execute on function public.dashboard_cards(jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.dashboard_cards(jsonb, jsonb, timestamptz) to authenticated;


-- -------------------------------------------------------------------------------------
-- senator_report_metrics
-- -------------------------------------------------------------------------------------

-- Section 8 "Senator report" for member p_member. The member dimension of p_filters is
-- replaced by p_member; the other dimensions apply. Keys:
--   led, supported                 initiatives in the period with M as a member lead / supporter
--   workload_led, workload_supported  open initiatives led / supported, now (any date)
--   workload_tasks                 open tasks owned by M, now
--   completed, discontinued        led or supported, kind done / discontinued, closed in P
--   communications_logged          M responsible, occurred in P
--   communications_participated    M a participant, occurred in P
--   followups_completed            tasks owned by M, done, closed in P
--   tasks_outstanding              tasks owned by M, open
--   progress_updates               progress updates by M in P (progress update ids)
--   collaborations                 initiatives in P with two or more owners, M one of them
--   collaboration_updates, collaboration_communications, collaboration_tasks
--                                  per collaboration (group_key = initiative id): M's
--                                  updates in P, communications M was responsible for in P
--                                  that link to it, tasks M completed on it in P
create function public.senator_report_metrics(
  p_member uuid,
  p_filters jsonb default '{}'::jsonb,
  p_now timestamptz default now()
)
returns table (key text, group_key text, value numeric, ids uuid[])
language plpgsql stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  f private.filters := private.parse_filters(p_filters);
  v_base jsonb;
  v_period jsonb;
  v_any jsonb;
  v_ini_p uuid[];
  v_ini_any uuid[];
  v_com_p uuid[];
  v_collab uuid[];
begin
  if p_member is null then
    raise exception 'Choose a member.' using errcode = '22023';
  end if;
  v_base := (case when jsonb_typeof(p_filters) = 'object' then p_filters else '{}'::jsonb end) - 'member';
  v_period := private.metric_filters(v_base, f.period_from, f.period_to);
  v_any := private.metric_any_date(v_base);
  v_ini_p := array(select i.id from public.filter_initiatives(v_period) i);
  v_ini_any := array(select i.id from public.filter_initiatives(v_any) i);
  v_com_p := array(select c.id from public.filter_communications(v_period) c);

  return query
  select x.k, null::text, count(o.initiative_id)::numeric,
         coalesce(array_agg(o.initiative_id order by o.initiative_id) filter (where o.initiative_id is not null), '{}')
  from (values ('led', 'lead'::public.owner_role), ('supported', 'supporter'::public.owner_role)) x(k, r)
  left join public.initiative_owners o
    on o.role = x.r and o.member_id = p_member and o.initiative_id = any (v_ini_p)
  group by x.k;

  return query
  select x.k, null::text, count(i.id)::numeric,
         coalesce(array_agg(i.id order by i.id) filter (where i.id is not null), '{}')
  from (values ('workload_led', 'lead'::public.owner_role),
               ('workload_supported', 'supporter'::public.owner_role)) x(k, r)
  left join (
    public.initiative_owners o
    join public.initiatives i on i.id = o.initiative_id
    join public.initiative_statuses s on s.id = i.status_id and s.kind not in ('done', 'discontinued')
  ) on o.role = x.r and o.member_id = p_member and o.initiative_id = any (v_ini_any)
  group by x.k;

  return query
  select x.k, null::text, count(t.id)::numeric, coalesce(array_agg(t.id order by t.id) filter (where t.id is not null), '{}')
  from (values ('workload_tasks'), ('tasks_outstanding')) x(k)
  left join public.filter_tasks(v_any || jsonb_build_object('member', jsonb_build_array(p_member)),
                                '{"status": ["open"]}'::jsonb) t on true
  group by x.k;

  return query
  select x.k, null::text, count(i.id)::numeric, coalesce(array_agg(i.id order by i.id) filter (where i.id is not null), '{}')
  from (values ('completed', 'done'::public.status_kind),
               ('discontinued', 'discontinued'::public.status_kind)) x(k, kind)
  left join (
    public.initiatives i join public.initiative_statuses s on s.id = i.status_id
  ) on s.kind = x.kind and i.id = any (v_ini_p)
       and private.local_date(i.closed_at) between f.period_from and f.period_to
       and exists (select 1 from public.initiative_owners o where o.initiative_id = i.id and o.member_id = p_member)
  group by x.k;

  return query
  select 'communications_logged', null::text, count(*)::numeric, coalesce(array_agg(c.id order by c.id), '{}')
  from public.communications c
  where c.id = any (v_com_p) and c.responsible_member_id = p_member;

  return query
  select 'communications_participated', null::text, count(*)::numeric, coalesce(array_agg(c.id order by c.id), '{}')
  from public.communications c
  where c.id = any (v_com_p)
    and exists (select 1 from public.communication_participants cp
                where cp.communication_id = c.id and cp.member_id = p_member);

  return query
  select 'followups_completed', null::text, count(*)::numeric, coalesce(array_agg(t.id order by t.id), '{}')
  from public.filter_tasks(v_period || jsonb_build_object('member', jsonb_build_array(p_member)),
                           '{"status": ["done"]}'::jsonb) t
  where private.local_date(t.closed_at) between f.period_from and f.period_to;

  return query
  select 'progress_updates', null::text, count(*)::numeric, coalesce(array_agg(pu.id order by pu.id), '{}')
  from public.progress_updates pu
  where pu.author_id = p_member and pu.initiative_id = any (v_ini_any)
    and private.local_date(pu.created_at) between f.period_from and f.period_to;

  v_collab := array(
    select i.id from public.initiatives i
    where i.id = any (v_ini_p)
      and exists (select 1 from public.initiative_owners o where o.initiative_id = i.id and o.member_id = p_member)
      and (select count(*) from public.initiative_owners o where o.initiative_id = i.id) >= 2
    order by i.id);

  return query select 'collaborations', null::text, cardinality(v_collab)::numeric, v_collab;

  return query
  select 'collaboration_updates', c.id::text, count(pu.id)::numeric,
         coalesce(array_agg(pu.id order by pu.id) filter (where pu.id is not null), '{}')
  from unnest(v_collab) c(id)
  left join public.progress_updates pu
    on pu.initiative_id = c.id and pu.author_id = p_member
   and private.local_date(pu.created_at) between f.period_from and f.period_to
  group by c.id;

  return query
  select 'collaboration_communications', c.id::text, count(m.id)::numeric,
         coalesce(array_agg(m.id order by m.id) filter (where m.id is not null), '{}')
  from unnest(v_collab) c(id)
  left join public.communications m
    on m.id = any (v_com_p) and m.responsible_member_id = p_member
   and exists (select 1 from public.record_links_both l
               where l.record_type = 'communication' and l.record_id = m.id
                 and l.linked_type = 'initiative' and l.linked_id = c.id)
  group by c.id;

  return query
  select 'collaboration_tasks', c.id::text, count(t.id)::numeric,
         coalesce(array_agg(t.id order by t.id) filter (where t.id is not null), '{}')
  from unnest(v_collab) c(id)
  left join public.tasks t
    on t.initiative_id = c.id and t.owner_id = p_member and t.status = 'done'
   and private.local_date(t.closed_at) between f.period_from and f.period_to
  group by c.id;
end
$$;

revoke execute on function public.senator_report_metrics(uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.senator_report_metrics(uuid, jsonb, timestamptz) to authenticated;


-- -------------------------------------------------------------------------------------
-- committee_report_metrics
-- -------------------------------------------------------------------------------------

-- Section 8 "Committee report" for committee p_committee. The committee dimension of
-- p_filters is replaced by p_committee; the other dimensions apply. Keys:
--   active                 open initiatives in P matching C (initiative_committees)
--   completed              matching C, kind done, closed in P
--   workload_led, workload_supported, workload_tasks
--                          per active member currently affiliated with C (group_key =
--                          member id): open initiatives led / supported, open tasks (now)
--   outstanding            open tasks linked to initiatives matching C
--   cross_committee        initiatives in P matching C and at least one other committee
--   communications         communications matching C, occurred in P
--   goals_total, goals_done, goals_discontinued, goals_on_track, goals_at_risk
--                          initiatives matching C with target_date in P, by state
--   goals_progress         done / (total - discontinued), 4 decimals; null when nothing
--                          counts (ids = the done initiatives)
create function public.committee_report_metrics(
  p_committee uuid,
  p_filters jsonb default '{}'::jsonb,
  p_now timestamptz default now()
)
returns table (key text, group_key text, value numeric, ids uuid[])
language plpgsql stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  f private.filters := private.parse_filters(p_filters);
  v_today date := private.app_today(p_now);
  v_overdue_days integer;
  v_others jsonb;
  v_base jsonb;
  v_ini_p uuid[];
  v_ini_any uuid[];
  v_ini_workload uuid[];
begin
  if p_committee is null then
    raise exception 'Choose a committee.' using errcode = '22023';
  end if;
  select s.overdue_update_days into v_overdue_days from public.settings s where s.id;
  v_overdue_days := coalesce(v_overdue_days, 14);

  v_others := (case when jsonb_typeof(p_filters) = 'object' then p_filters else '{}'::jsonb end) - 'committee';
  v_base := v_others || jsonb_build_object('committee', jsonb_build_array(p_committee));
  v_ini_p := array(select i.id from public.filter_initiatives(
    private.metric_filters(v_base, f.period_from, f.period_to)) i);
  v_ini_any := array(select i.id from public.filter_initiatives(private.metric_any_date(v_base)) i);
  v_ini_workload := array(select i.id from public.filter_initiatives(private.metric_any_date(v_others)) i);

  return query
  select 'active', null::text, count(*)::numeric, coalesce(array_agg(i.id order by i.id), '{}')
  from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
  where i.id = any (v_ini_p) and s.kind not in ('done', 'discontinued');

  return query
  select 'completed', null::text, count(*)::numeric, coalesce(array_agg(i.id order by i.id), '{}')
  from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
  where i.id = any (v_ini_p) and s.kind = 'done'
    and private.local_date(i.closed_at) between f.period_from and f.period_to;

  -- Workload of the committee's current members (positions and roster), active ones only.
  return query
  with roster as (
    select distinct ma.member_id
    from public.member_affiliations ma
    join public.members m on m.id = ma.member_id and m.status = 'active'
    where ma.committee_id = p_committee
      and ma.starts_at <= p_now and (ma.ends_at is null or ma.ends_at > p_now)
  ), roles as (
    select * from (values ('workload_led', 'lead'::public.owner_role),
                          ('workload_supported', 'supporter'::public.owner_role)) x(k, r)
  )
  select x.k, r.member_id::text, count(i.id)::numeric,
         coalesce(array_agg(i.id order by i.id) filter (where i.id is not null), '{}')
  from roster r
  cross join roles x
  left join (
    public.initiative_owners o
    join public.initiatives i on i.id = o.initiative_id
    join public.initiative_statuses s on s.id = i.status_id and s.kind not in ('done', 'discontinued')
  ) on o.member_id = r.member_id and o.role = x.r and o.initiative_id = any (v_ini_workload)
  group by x.k, r.member_id;

  return query
  with roster as (
    select distinct ma.member_id
    from public.member_affiliations ma
    join public.members m on m.id = ma.member_id and m.status = 'active'
    where ma.committee_id = p_committee
      and ma.starts_at <= p_now and (ma.ends_at is null or ma.ends_at > p_now)
  ), open_tasks as (
    select t.id, t.owner_id
    from public.filter_tasks(private.metric_any_date(v_others), '{"status": ["open"]}'::jsonb) t
  )
  select 'workload_tasks', r.member_id::text, count(t.id)::numeric,
         coalesce(array_agg(t.id order by t.id) filter (where t.id is not null), '{}')
  from roster r
  left join open_tasks t on t.owner_id = r.member_id
  group by r.member_id;

  return query
  select 'outstanding', null::text, count(*)::numeric, coalesce(array_agg(t.id order by t.id), '{}')
  from public.tasks t
  where t.status = 'open' and t.initiative_id = any (v_ini_any);

  return query
  select 'cross_committee', null::text, count(*)::numeric, coalesce(array_agg(i.id order by i.id), '{}')
  from public.initiatives i
  where i.id = any (v_ini_p)
    and exists (select 1 from public.initiative_committees ic
                where ic.initiative_id = i.id and ic.committee_id <> p_committee);

  return query
  select 'communications', null::text, count(*)::numeric, coalesce(array_agg(c.id order by c.id), '{}')
  from public.filter_communications(private.metric_filters(v_base, f.period_from, f.period_to)) c;

  -- Progress against committee goals: initiatives matching C due in the period.
  return query
  with goals as (
    select i.id, s.kind,
           s.kind not in ('done', 'discontinued') as open,
           private.local_date(i.last_update_at) + v_overdue_days <= v_today as update_overdue,
           i.target_date
    from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
    where i.id = any (v_ini_any) and i.target_date between f.period_from and f.period_to
  ), states as (
    select 'goals_total' as k, g.id from goals g
    union all select 'goals_done', g.id from goals g where g.kind = 'done'
    union all select 'goals_discontinued', g.id from goals g where g.kind = 'discontinued'
    union all select 'goals_on_track', g.id from goals g
      where g.open and g.target_date >= v_today and not g.update_overdue and g.kind <> 'attention'
    union all select 'goals_at_risk', g.id from goals g
      where g.open and (g.kind = 'attention' or g.update_overdue or g.target_date < v_today)
  ), counts as (
    select x.k, count(st.id)::numeric as n,
           coalesce(array_agg(st.id order by st.id) filter (where st.id is not null), '{}') as ids
    from (values ('goals_total'), ('goals_done'), ('goals_discontinued'), ('goals_on_track'),
                 ('goals_at_risk')) x(k)
    left join states st on st.k = x.k
    group by x.k
  )
  select c.k, null::text, c.n, c.ids from counts c
  union all
  select 'goals_progress', null::text,
         round(d.n / nullif(t.n - x.n, 0), 4), d.ids
  from counts t, counts d, counts x
  where t.k = 'goals_total' and d.k = 'goals_done' and x.k = 'goals_discontinued';
end
$$;

revoke execute on function public.committee_report_metrics(uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.committee_report_metrics(uuid, jsonb, timestamptz) to authenticated;


-- The helpers run inside the invoker functions above, so members need them; anon does not.
-- (Granted one by one: a blanket grant on the schema would undo earlier revokes, such as
-- private.notify's.)
revoke execute on function private.metric_wanted(text[], text), private.metric_filters(jsonb, date, date),
  private.metric_any_date(jsonb), private.initiative_period_key(timestamptz) from public, anon;
grant execute on function private.metric_wanted(text[], text), private.metric_filters(jsonb, date, date),
  private.metric_any_date(jsonb), private.initiative_period_key(timestamptz) to authenticated, service_role;
