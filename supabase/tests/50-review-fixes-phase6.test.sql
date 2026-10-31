-- Task 6.R: review fixes. A Senator's report is for that Senator or Leadership; "current
-- position" means one thing for escalations and committee leaders; the email queue skips
-- deactivated members and never hands out a message already sent.
begin;
\ir fixtures/rls.psql
select plan(21);

-- 1. senator_report_metrics access -------------------------------------------------------------
select ok(tests.owner_can('leadership', $$select * from private.senator_report_core(tests.id('member:senator'))$$),
  'control: the report computes');
select ok(tests.can_as('senator', $$select * from public.senator_report_metrics(tests.id('member:senator'))$$),
  'a Senator can generate their own report');
select ok(not tests.can_as('senator', $$select * from public.senator_report_metrics(tests.id('member:other'))$$),
  'but not another Senator''s');
select ok(not tests.can_as('committee_lead', $$select * from public.senator_report_metrics(tests.id('member:senator'))$$),
  'a Committee Lead cannot read a Senator''s report');
select ok(not tests.can_as('viewer', $$select * from public.senator_report_metrics(tests.id('member:senator'))$$),
  'nor can a Viewer');
select ok(tests.can_as('leadership', $$select * from public.senator_report_metrics(tests.id('member:senator'))$$),
  'Leadership can generate any member''s report');
select ok(tests.can_as('committee_lead', $$select * from public.senator_report_metrics(tests.id('member:committee_lead'))$$),
  'a Committee Lead can generate their own');
select ok(not tests.can_as('anon', $$select * from public.senator_report_metrics(tests.id('member:senator'))$$),
  'an anonymous caller cannot');
select throws_ok(
  $$select tests.run_as('senator', $q$select * from public.senator_report_metrics(tests.id('member:other'))$q$)$$,
  '42501', null, 'the refusal is an error, not an empty report');
select throws_ok($$select * from public.senator_report_metrics(null)$$, '22023', null, 'a member is still required');

-- 2. "current" positions ------------------------------------------------------------------------
select tests.add_member('p_future_end');
select tests.add_member('p_ended');
select tests.add_member('p_future_start');
select tests.assign('p_future_end', 'president');
select tests.assign('p_ended', 'president');
select tests.assign('p_future_start', 'president');
update public.member_positions set assigned_at = '2026-01-01', ended_at = '2026-12-31'
  where id = tests.id('assignment:p_future_end');
update public.member_positions set assigned_at = '2026-01-01', ended_at = '2026-11-19'
  where id = tests.id('assignment:p_ended');
update public.member_positions set assigned_at = '2026-12-01', ended_at = null
  where id = tests.id('assignment:p_future_start');

update public.tasks set status = 'cancelled';
update public.initiatives set last_update_at = '2026-10-31 16:00:00+00';
insert into public.escalation_recipient_positions (position_id) values (tests.id('position:president'));
select public.run_reminders('2026-11-20T17:00:00Z');

create function pg_temp.esc(p_member text) returns bigint language sql as $$
  select count(*) from public.reminder_log
  where kind = 'escalation' and recipient_id = tests.id('member:' || p_member)
$$;
select ok(pg_temp.esc('p_future_end') > 0, 'a holder whose end date is in the future still gets escalations');
select is(pg_temp.esc('p_ended'), 0::bigint, 'one who ended yesterday does not');
select is(pg_temp.esc('p_future_start'), 0::bigint, 'one assigned for the future does not yet');
select ok(pg_temp.esc('leadership') > 0, 'an open-ended holder does');

-- committee leaders (evaluated at the real now())
select tests.add_member('c_future_end');
select tests.add_member('c_ended');
select tests.add_member('c_future_start');
select tests.assign('c_future_end', 'chair', 'aa');
select tests.assign('c_ended', 'chair', 'aa');
select tests.assign('c_future_start', 'chair', 'aa');
update public.member_positions set assigned_at = now() - interval '60 days', ended_at = now() + interval '30 days'
  where id = tests.id('assignment:c_future_end');
update public.member_positions set assigned_at = now() - interval '60 days', ended_at = now() - interval '1 day'
  where id = tests.id('assignment:c_ended');
update public.member_positions set assigned_at = now() + interval '30 days', ended_at = null
  where id = tests.id('assignment:c_future_start');
select ok(tests.id('member:c_future_end') in (select private.committee_leaders(tests.id('committee:aa'))),
  'a committee lead with a future end date is a current lead');
select ok(tests.id('member:c_ended') not in (select private.committee_leaders(tests.id('committee:aa'))),
  'one who ended yesterday is not');
select ok(tests.id('member:c_future_start') not in (select private.committee_leaders(tests.id('committee:aa'))),
  'one assigned for the future is not yet');

-- 3. the email queue ---------------------------------------------------------------------------
select tests.add_member('mail_gone');
select tests.add_member('mail_sent');
select private.notify(tests.id('member:mail_gone'), 'escalated', 'gone', null, '/');
select private.notify(tests.id('member:mail_sent'), 'escalated', 'sent already', null, '/');
update public.members set status = 'deactivated', deactivated_at = now() where id = tests.id('member:mail_gone');
select public.mark_email_sent(n.id) from public.notifications n where n.recipient_id = tests.id('member:mail_sent');
create temp table batch on commit drop as select * from public.claim_pending_emails(500);
select is((select count(*) from batch where title in ('gone', 'sent already')), 0::bigint,
  'neither a deactivated member''s email nor an already-sent one is handed out');
select is((select email_status::text from public.notifications where title = 'gone'), 'skipped',
  'the deactivated member''s email is skipped');
select is((select email_status::text || ':' || (emailed_at is not null)::text from public.notifications
  where title = 'sent already'), 'sent:true', 'an email marked sent is finished, not re-sent');
select ok(not has_function_privilege('authenticated', 'public.mark_email_sent(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.mark_email_sent(uuid)', 'execute'),
  'mark_email_sent is for the service role only');

select * from finish();
rollback;
