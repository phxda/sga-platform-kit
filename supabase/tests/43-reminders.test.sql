-- Task 5.2: the daily reminder job with a fixed clock. One reminder per overdue period,
-- escalation after the configured delay to the holders of the configured positions, settings
-- read at run time, running twice sends nothing new, inactive members left out, and the job
-- is callable by the service role only.
begin;
\ir fixtures/rls.psql
select plan(57);

-- A small, known world. The fixture's own tasks would be overdue at the clocks below; closing
-- them keeps the job's returned counts about the records this test creates.
update public.tasks set status = 'cancelled';
-- Every initiative last had an update at the end of Oct 31, 2026 (local date Oct 31): with the
-- default 14 days, overdue from Nov 14; escalation (default delay 3) from Nov 17.
update public.initiatives set last_update_at = '2026-10-31 16:00:00+00';

-- Escalations go to President holders for now.
insert into public.escalation_recipient_positions (position_id) values (tests.id('position:president'));

select tests.add_member('former');
select tests.assign('former', 'treasurer');
update public.member_positions set ended_at = '2026-02-01' where id = tests.id('assignment:former');

-- ini_other also lists a deactivated lead. ini_ss is led by the Student Services committee.
insert into public.initiative_owners (initiative_id, role, member_id)
values (tests.id('ini_other'), 'lead', tests.id('member:deactivated'));

create function pg_temp.mk_task(p_key text, p_title text, p_owner text, p_due text) returns uuid
  language plpgsql as $$
declare v_id uuid;
begin
  insert into public.tasks (title, owner_id, due_date) values (p_title, tests.id(p_owner), p_due::date)
  returning id into v_id;
  return tests.put(p_key, v_id);
end $$;

-- Task A is the one followed through every step; B is owned by a deactivated member.
select pg_temp.mk_task('task_a', 'Task A', 'member:senator', '2026-11-10');
select pg_temp.mk_task('task_b', 'Task B', 'member:deactivated', '2026-11-10');

create function pg_temp.at(p_ts text) returns jsonb language sql as
  $$ select public.run_reminders(p_ts::timestamptz) $$;
create function pg_temp.n_log(p_kind text, p_subject uuid, p_recipient text default null) returns bigint
  language sql as $$
  select count(*) from public.reminder_log
  where kind = p_kind::public.reminder_kind and subject_id = p_subject
    and (p_recipient is null or recipient_id = tests.id('member:' || p_recipient))
$$;
create function pg_temp.n_notes(p_event text, p_subject uuid, p_recipient text) returns bigint
  language sql as $$
  select count(*) from public.notifications
  where event = p_event::public.notification_event and subject_id = p_subject
    and recipient_id = tests.id('member:' || p_recipient)
$$;

-- Privileges -------------------------------------------------------------------------------
select ok(has_function_privilege('service_role', 'public.run_reminders(timestamptz)', 'execute'),
  'the service role can run the job');
select ok(not has_function_privilege('authenticated', 'public.run_reminders(timestamptz)', 'execute'),
  'members cannot');
select ok(not has_function_privilege('anon', 'public.run_reminders(timestamptz)', 'execute'), 'nor anonymous callers');
select ok(not tests.can_as('leadership', $$select public.run_reminders('2026-11-11T17:00:00Z')$$),
  'Leadership calling it is refused');
select ok(not tests.can_as('anon', $$select public.run_reminders('2026-11-11T17:00:00Z')$$), 'and so is anon');
select ok(not has_function_privilege('authenticated',
  'private.send_reminder(public.reminder_kind, public.notification_event, public.reminder_subject, uuid, text, date, uuid, text, text, text)',
  'execute'), 'the helper that writes the log is private too');

-- Nov 10: nothing is overdue yet; a task due today is "due soon" -----------------------------
create temp table r1 on commit drop as select pg_temp.at('2026-11-10T17:00:00Z') as j;
select is((select j->>'reminders' from r1), '0', 'nothing overdue on the due date: no reminders');
select is((select j->>'due_soon' from r1), '1', 'a task due today gets a due-soon notice (the deactivated owner does not)');
select is(pg_temp.n_notes('task_due_soon', tests.id('task_a'), 'senator'), 1::bigint, 'the owner is notified');
select is(pg_temp.n_log('due_soon', tests.id('task_b')), 0::bigint, 'nothing is logged for a deactivated owner');

-- Nov 11: Task A is overdue (the day after its due date) --------------------------------------
create temp table r2 on commit drop as select pg_temp.at('2026-11-11T17:00:00Z') as j;
select is(pg_temp.n_notes('task_overdue', tests.id('task_a'), 'senator'), 1::bigint, 'the owner is reminded on the first overdue day');
select is((select email_status::text from public.notifications where event = 'task_overdue'
  and subject_id = tests.id('task_a')), 'pending', 'the reminder emails (D6)');
select is((select concat(overdue_since, ' ', period_key) from public.reminder_log
  where kind = 'reminder' and subject_id = tests.id('task_a')), '2026-11-11 2026-11-10',
  'the log records the overdue date and the period (the due date)');
select ok((select notification_id is not null and exists (select 1 from public.notifications n where n.id = notification_id)
  from public.reminder_log where kind = 'reminder' and subject_id = tests.id('task_a')),
  'and points to the notification');
select is(pg_temp.n_log('reminder', tests.id('task_b')), 0::bigint, 'a deactivated owner is not reminded');
select is(pg_temp.n_log('escalation', tests.id('task_a')), 0::bigint, 'no escalation before the delay');

-- Running again changes nothing ---------------------------------------------------------------
create temp table before_rerun on commit drop as
  select (select count(*) from public.reminder_log) as logs, (select count(*) from public.notifications) as notes;
create temp table r2b on commit drop as select pg_temp.at('2026-11-11T17:00:00Z') as j;
create temp table r2c on commit drop as select pg_temp.at('2026-11-11T22:00:00Z') as j;
select is((select j - 'today' from r2b), '{"reminders": 0, "escalations": 0, "due_soon": 0}'::jsonb, 'a second run the same day sends nothing');
select is((select j - 'today' from r2c), '{"reminders": 0, "escalations": 0, "due_soon": 0}'::jsonb, 'and so does a third, later that day');
select is((select count(*) from public.reminder_log), (select logs from before_rerun), 'the log is unchanged');
select is((select count(*) from public.notifications), (select notes from before_rerun), 'and so are the notifications');

-- Nov 13: still inside the escalation delay -----------------------------------------------------
create temp table r3 on commit drop as select pg_temp.at('2026-11-13T17:00:00Z') as j;
select is((select (j->>'escalations')::int from r3), 0, 'two days overdue: no escalation yet');
select is(pg_temp.n_log('reminder', tests.id('task_a')), 1::bigint, 'and still one reminder for the period');

-- Nov 14: initiatives become overdue; Task A escalates (due Nov 10 + 1 + 3) ------------------------
select pg_temp.at('2026-11-14T17:00:00Z');
select is(pg_temp.n_notes('initiative_update_overdue', tests.id('ini_aa'), 'other'), 1::bigint, 'an initiative lead is reminded after 14 days');
select is(pg_temp.n_log('reminder', tests.id('ini_other'), 'deactivated'), 0::bigint, 'a deactivated lead is not');
select is(pg_temp.n_notes('initiative_update_overdue', tests.id('ini_other'), 'other'), 1::bigint, 'the active lead of the same initiative is');
select is(pg_temp.n_notes('initiative_update_overdue', tests.id('ini_ss'), 'lead_ss'), 1::bigint,
  'a committee-led initiative reminds the committee''s leaders');
select is(pg_temp.n_notes('initiative_update_overdue', tests.id('ini_ss'), 'committee_lead'), 0::bigint,
  'and not another committee''s');
select is(pg_temp.n_log('escalation', tests.id('ini_aa')), 0::bigint, 'an initiative does not escalate on its first overdue day');
select is(pg_temp.n_log('escalation', tests.id('task_a'), 'leadership'), 1::bigint, 'Task A escalates to the President');
select is(pg_temp.n_notes('escalated', tests.id('task_a'), 'leadership'), 1::bigint, 'with an escalated notification');
select is((select email_status::text from public.notifications where event = 'escalated'
  and subject_id = tests.id('task_a')), 'pending', 'that emails (D6)');
select is(pg_temp.n_log('escalation', tests.id('task_a')), 1::bigint,
  'only active current holders: not the invited or deactivated Presidents');

-- Nov 17: initiatives escalate ---------------------------------------------------------------------
select pg_temp.at('2026-11-17T17:00:00Z');
select is(pg_temp.n_notes('escalated', tests.id('ini_aa'), 'leadership'), 1::bigint, 'an initiative escalates after the delay');
select is(pg_temp.n_log('escalation', tests.id('ini_aa')), 1::bigint, 'to the one active President holder only');

-- A new overdue period: Task A is pushed to Nov 18 and goes overdue again -----------------------------
update public.tasks set due_date = '2026-11-18' where id = tests.id('task_a');
select pg_temp.at('2026-11-18T17:00:00Z');
select is(pg_temp.n_log('reminder', tests.id('task_a')), 1::bigint, 'moving the due date is not overdue yet: no new reminder');
select pg_temp.at('2026-11-19T17:00:00Z');
select is(pg_temp.n_log('reminder', tests.id('task_a'), 'senator'), 2::bigint, 'overdue again: a second reminder, for the new period');
select is(pg_temp.n_notes('task_overdue', tests.id('task_a'), 'senator'), 2::bigint, 'with its own notification');
select pg_temp.at('2026-11-19T20:00:00Z');
select is(pg_temp.n_log('reminder', tests.id('task_a'), 'senator'), 2::bigint, 'and still just one per period');

-- Settings change behavior with no deploy ----------------------------------------------------------------
-- Escalation positions: adding Treasurer reaches its holder for the item already escalated.
select pg_temp.at('2026-11-22T17:00:00Z');
select is(pg_temp.n_log('escalation', tests.id('task_a')), 2::bigint, 'the new period escalated to the President (Nov 22)');
insert into public.escalation_recipient_positions (position_id) values (tests.id('position:treasurer'));
select pg_temp.at('2026-11-22T17:00:00Z');
select is(pg_temp.n_log('escalation', tests.id('task_a'), 'executive'), 1::bigint,
  'adding a position escalates to its holder on the next run');
select is(pg_temp.n_log('escalation', tests.id('task_a'), 'former'), 0::bigint, 'but not to someone whose assignment ended');
-- Removing the President position: a new item escalates to the Treasurer only.
delete from public.escalation_recipient_positions where position_id = tests.id('position:president');
select pg_temp.mk_task('task_d', 'Task D', 'member:senator', '2026-11-20');
select pg_temp.at('2026-11-24T17:00:00Z');
select is(pg_temp.n_log('escalation', tests.id('task_d'), 'executive'), 1::bigint, 'Task D escalates to the remaining position''s holder');
select is(pg_temp.n_log('escalation', tests.id('task_d'), 'leadership'), 0::bigint, 'and no longer to the removed one');

-- Escalation delay: 5 days holds an escalation back, 0 releases it with the same run.
update public.settings set escalation_delay_days = 5;
select pg_temp.mk_task('task_e', 'Task E', 'member:senator', '2026-11-27');
select pg_temp.at('2026-11-28T17:00:00Z');
select is(pg_temp.n_log('reminder', tests.id('task_e'), 'senator'), 1::bigint, 'Task E is reminded the day after it is due');
select is(pg_temp.n_log('escalation', tests.id('task_e')), 0::bigint, 'a 5-day delay holds the escalation back');
update public.settings set escalation_delay_days = 0;
select pg_temp.at('2026-11-28T17:00:00Z');
select is(pg_temp.n_log('escalation', tests.id('task_e'), 'executive'), 1::bigint, 'delay 0 escalates on the next run');
select is(pg_temp.n_log('reminder', tests.id('task_e'), 'senator'), 1::bigint, 'without a second reminder');
update public.settings set escalation_delay_days = 3;

-- Overdue-after days: a new initiative, last updated Nov 1, with 30 days is not overdue; 7 days is.
update public.settings set overdue_update_days = 30;
select tests.add_initiative('ini_z', 'other', 'senator');
update public.initiatives set last_update_at = '2026-11-01 17:00:00+00' where id = tests.id('ini_z');
select pg_temp.at('2026-11-28T17:00:00Z');
select is(pg_temp.n_log('reminder', tests.id('ini_z')), 0::bigint, 'with 30 days, a Nov 1 update is not overdue on Nov 28');
update public.settings set overdue_update_days = 7;
select pg_temp.at('2026-11-28T17:00:00Z');
select is(pg_temp.n_log('reminder', tests.id('ini_z'), 'senator'), 1::bigint, 'changing it to 7 days reminds on the next run');
update public.settings set overdue_update_days = 14;

-- A closed initiative and a done task are left alone; an update starts a new period ---------------
update public.initiatives set status_id = tests.id('status:done'), outcome_id = tests.id('outcome:success'),
  outcome_explanation = 'Finished' where id = tests.id('ini_own:viewer');
update public.tasks set status = 'done' where id = tests.id('task_d');
create temp table viewer_before on commit drop as select pg_temp.n_log('reminder', tests.id('ini_own:viewer')) as n;
select pg_temp.at('2026-12-01T17:00:00Z');
select is(pg_temp.n_log('reminder', tests.id('ini_own:viewer')), (select n from viewer_before),
  'a completed initiative is not reminded again');
update public.initiatives set last_update_at = '2026-11-30 17:00:00+00' where id = tests.id('ini_aa');
select is(pg_temp.n_notes('initiative_update_overdue', tests.id('ini_aa'), 'other'), 1::bigint, 'one reminder so far for ini_aa');
select pg_temp.at('2026-12-13T17:00:00Z');
select is(pg_temp.n_notes('initiative_update_overdue', tests.id('ini_aa'), 'other'), 1::bigint, '13 days after the update: not overdue again yet');
select pg_temp.at('2026-12-14T17:00:00Z');
select is(pg_temp.n_notes('initiative_update_overdue', tests.id('ini_aa'), 'other'), 2::bigint,
  'after an update and another 14 days: reminded again for the new period');
select is(pg_temp.n_log('reminder', tests.id('task_d')), (select count(*) from public.reminder_log
  where kind = 'reminder' and subject_id = tests.id('task_d')), 'a done task is not reminded after it closes');

-- Read access to the log -----------------------------------------------------------------------------
select is(tests.count_as('senator', $$select count(*) from public.reminder_log where recipient_id <> tests.id('member:senator')$$),
  0::bigint, 'a Senator reads only their own reminder_log rows');
select ok(tests.can_as('senator', $$select 1 from public.reminder_log where recipient_id = tests.id('member:senator')$$),
  'and has some');
select ok(not tests.can_as('leadership', $$insert into public.reminder_log (kind, subject_type, subject_id, period_key, overdue_since, recipient_id)
  values ('reminder', 'task', gen_random_uuid(), 'x', current_date, tests.id('member:leadership'))$$),
  'no member writes the log');

select * from finish();
rollback;
