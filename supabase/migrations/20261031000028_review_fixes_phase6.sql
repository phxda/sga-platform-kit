-- Task 6.R: review fixes.
--
-- 1. senator_report_metrics had no access check: any signed-in member could generate another
--    Senator's report (D4: Senators see their own). The computation moves, unchanged, to
--    private.senator_report_core; the public function allows the caller's own member id or
--    anyone with committee_report_any (Leadership), and raises 42501 for everyone else.
--    Both stay security invoker, so row security still decides what is counted.
-- 2. "Current position" now means one thing everywhere: assigned_at <= at and (ended_at is
--    null or ended_at > at), as private.current_position_assignments and
--    member_position_details.is_current define it. Escalation holders (run_reminders) and
--    committee leaders used `ended_at is null`, so a position given a future end date
--    stopped receiving escalations early and one assigned for the future received them early.

create function private.position_is_current(p_assigned_at timestamptz, p_ended_at timestamptz,
                                            p_at timestamptz default now())
returns boolean
language sql immutable parallel safe
set search_path = ''
as $$
  select p_assigned_at <= p_at and (p_ended_at is null or p_ended_at > p_at)
$$;
revoke execute on function private.position_is_current(timestamptz, timestamptz, timestamptz)
  from public, anon;
grant execute on function private.position_is_current(timestamptz, timestamptz, timestamptz) to authenticated, service_role;

create or replace function private.committee_leaders(p_committee uuid)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select distinct mp.member_id
  from public.member_positions mp
  join public.positions p on p.id = mp.position_id
  join public.members m on m.id = mp.member_id
  where private.position_is_current(mp.assigned_at, mp.ended_at)
    and p.tier = 'committee_lead'
    and coalesce(mp.committee_id, p.committee_id) = p_committee
    and m.status = 'active'
$$;


alter function public.senator_report_metrics(uuid, jsonb, timestamptz) set schema private;
alter function private.senator_report_metrics(uuid, jsonb, timestamptz) rename to senator_report_core;

revoke execute on function private.senator_report_core(uuid, jsonb, timestamptz) from public, anon;
grant execute on function private.senator_report_core(uuid, jsonb, timestamptz) to authenticated;

create function public.senator_report_metrics(
  p_member uuid,
  p_filters jsonb default '{}'::jsonb,
  p_now timestamptz default now()
)
returns table (key text, group_key text, value numeric, ids uuid[])
language plpgsql stable
set search_path = ''
as $$
begin
  if p_member is null then
    raise exception 'Choose a member.' using errcode = '22023';
  end if;
  if not (p_member = private.current_member_id() or private.has_capability('committee_report_any')) then
    raise exception 'You cannot generate this member''s report.' using errcode = '42501';
  end if;
  return query select * from private.senator_report_core(p_member, p_filters, p_now);
end
$$;

revoke execute on function public.senator_report_metrics(uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.senator_report_metrics(uuid, jsonb, timestamptz) to authenticated;


create or replace function public.run_reminders(p_now timestamptz default now())
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_today date := private.app_today(p_now);
  v_overdue_days integer;
  v_delay integer;
  v_soon_days integer;
  v_reminders integer := 0;
  v_escalations integer := 0;
  v_due_soon integer := 0;
  v_holders uuid[];
  r record;
  v_who uuid;
  v_period text;
  v_url text;
  v_since text;
begin
  select s.overdue_update_days, s.escalation_delay_days, s.due_soon_days
    into v_overdue_days, v_delay, v_soon_days
  from public.settings s where s.id;
  v_overdue_days := coalesce(v_overdue_days, 14);
  v_delay := coalesce(v_delay, 3);
  v_soon_days := coalesce(v_soon_days, 1);

  -- Active holders of the configured escalation positions (D6).
  select coalesce(array_agg(distinct mp.member_id), '{}') into v_holders
  from public.member_positions mp
  join public.escalation_recipient_positions e on e.position_id = mp.position_id
  join public.members m on m.id = mp.member_id
  where private.position_is_current(mp.assigned_at, mp.ended_at, p_now) and m.status = 'active';

  -- Initiatives whose update is overdue -------------------------------------------------
  for r in
    select i.id, i.ref, i.title, i.last_update_at,
           private.local_date(i.last_update_at) + v_overdue_days as overdue_since
    from public.initiatives i
    join public.initiative_statuses st on st.id = i.status_id
    where st.kind not in ('done', 'discontinued')
      and private.local_date(i.last_update_at) + v_overdue_days <= v_today
  loop
    v_period := to_char(r.last_update_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
    v_url := '/initiatives/' || r.ref;
    v_since := to_char(private.local_date(r.last_update_at), 'FMMon FMDD, YYYY');

    for v_who in
      select l.id from (select private.initiative_leads(r.id) as id) l
      join public.members m on m.id = l.id and m.status = 'active'
    loop
      if private.send_reminder('reminder', 'initiative_update_overdue', 'initiative', r.id, v_period,
           r.overdue_since, v_who,
           r.ref || ' needs a progress update',
           r.title || '. No update since ' || v_since || ' (' || (v_today - private.local_date(r.last_update_at))
             || ' days).',
           v_url) then
        v_reminders := v_reminders + 1;
      end if;
    end loop;

    if v_today >= r.overdue_since + v_delay then
      foreach v_who in array v_holders loop
        if private.send_reminder('escalation', 'escalated', 'initiative', r.id, v_period,
             r.overdue_since, v_who,
             'Escalated: ' || r.ref || ' is overdue for an update',
             r.title || '. No update since ' || v_since || '. Lead: '
               || coalesce((select string_agg(coalesce(m.display_name, 'unknown'), ', ')
                            from public.initiative_owners o join public.members m on m.id = o.member_id
                            where o.initiative_id = r.id and o.role = 'lead'), 'none')
               || '.',
             v_url) then
          v_escalations := v_escalations + 1;
        end if;
      end loop;
    end if;
  end loop;

  -- Overdue tasks and follow-ups --------------------------------------------------------
  for r in
    select t.id, t.ref, t.title, t.due_date, t.owner_id, t.due_date + 1 as overdue_since,
           coalesce(private.initiative_url(t.initiative_id),
                    (select '/communications/' || c.ref from public.communications c
                      where c.id = t.communication_id),
                    '/my-work') as url,
           (select m.display_name from public.members m where m.id = t.owner_id) as owner_name
    from public.tasks t
    where t.status = 'open' and t.due_date < v_today
  loop
    v_period := r.due_date::text;
    v_since := to_char(r.due_date, 'FMMon FMDD, YYYY');

    if exists (select 1 from public.members m where m.id = r.owner_id and m.status = 'active') then
      if private.send_reminder('reminder', 'task_overdue', 'task', r.id, v_period, r.overdue_since,
           r.owner_id, r.ref || ' is overdue', r.title || '. Was due ' || v_since || '.', r.url) then
        v_reminders := v_reminders + 1;
      end if;
    end if;

    if v_today >= r.overdue_since + v_delay then
      foreach v_who in array v_holders loop
        if private.send_reminder('escalation', 'escalated', 'task', r.id, v_period, r.overdue_since,
             v_who, 'Escalated: ' || r.ref || ' is overdue',
             r.title || '. Was due ' || v_since || '. Owner: ' || coalesce(r.owner_name, 'unknown') || '.',
             r.url) then
          v_escalations := v_escalations + 1;
        end if;
      end loop;
    end if;
  end loop;

  -- Tasks due soon (preference-controlled email; overdue_since is the day it would turn overdue)
  for r in
    select t.id, t.ref, t.title, t.due_date, t.owner_id,
           coalesce(private.initiative_url(t.initiative_id),
                    (select '/communications/' || c.ref from public.communications c
                      where c.id = t.communication_id),
                    '/my-work') as url
    from public.tasks t
    join public.members m on m.id = t.owner_id and m.status = 'active'
    where t.status = 'open' and t.due_date between v_today and v_today + v_soon_days
  loop
    if private.send_reminder('due_soon', 'task_due_soon', 'task', r.id, r.due_date::text, r.due_date + 1,
         r.owner_id,
         r.ref || case when r.due_date = v_today then ' is due today' else ' is due soon' end,
         r.title || '. Due ' || to_char(r.due_date, 'FMMon FMDD, YYYY') || '.', r.url) then
      v_due_soon := v_due_soon + 1;
    end if;
  end loop;

  return jsonb_build_object('today', v_today, 'reminders', v_reminders, 'escalations', v_escalations,
                            'due_soon', v_due_soon);
end
$$;
