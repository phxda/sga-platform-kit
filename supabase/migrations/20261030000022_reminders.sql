-- =====================================================================================
-- Task 5.2: reminders and escalation (ARCHITECTURE.md section 9, D6).
--
-- public.run_reminders(p_now) is the daily job. The app route /api/jobs/reminders calls it
-- with the service role (pg_cron + pg_net hit that route; see docs/LAUNCH.md). It is the only
-- thing that writes reminder_log, and it is safe to run any number of times a day:
--   * "Overdue" is never stored. An initiative's update is overdue when
--     local(last_update_at) + settings.overdue_update_days <= today; a task is overdue the
--     day after its due date. Settings are read on every run, so a changed value takes effect
--     on the next run with no deploy.
--   * An overdue period is named by period_key (initiative: last_update_at; task: due_date).
--     reminder_log's unique key (kind, subject, period_key, recipient) means a recipient is
--     reminded once per period, and only a newly inserted row creates a notification.
--     Posting an update or moving a due date starts a new period.
--   * Escalation goes to the active holders of the positions in
--     escalation_recipient_positions once today >= overdue_since + escalation_delay_days
--     (delay 0 escalates in the same run as the reminder).
--   * Inactive members (invited, deactivated) are never reminded and never count as holders.
-- The clock is the p_now parameter, so tests use a fixed one.
-- =====================================================================================

-- Logs one reminder and notifies its recipient, unless that (kind, subject, period,
-- recipient) was already sent. Returns true when something new was sent.
create function private.send_reminder(
  p_kind public.reminder_kind,
  p_event public.notification_event,
  p_subject public.reminder_subject,
  p_subject_id uuid,
  p_period text,
  p_overdue_since date,
  p_recipient uuid,
  p_title text,
  p_body text,
  p_url text
)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_log uuid;
  v_notification uuid;
begin
  insert into public.reminder_log (kind, subject_type, subject_id, period_key, overdue_since, recipient_id)
  values (p_kind, p_subject, p_subject_id, p_period, p_overdue_since, p_recipient)
  on conflict on constraint reminder_log_once do nothing
  returning id into v_log;
  if v_log is null then
    return false;
  end if;
  v_notification := private.notify(
    p_recipient, p_event, p_title, p_body, p_url, p_subject::text, p_subject_id, null,
    'reminder:' || p_kind::text || ':' || p_subject::text || ':' || p_subject_id::text || ':' || p_period);
  update public.reminder_log set notification_id = v_notification where id = v_log;
  return true;
end
$$;

create function public.run_reminders(p_now timestamptz default now())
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
  where mp.ended_at is null and m.status = 'active';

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

revoke execute on function
  private.send_reminder(public.reminder_kind, public.notification_event, public.reminder_subject, uuid,
                        text, date, uuid, text, text, text),
  public.run_reminders(timestamptz)
from public, anon, authenticated;

grant execute on function public.run_reminders(timestamptz) to service_role;
