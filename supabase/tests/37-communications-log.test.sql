-- Task 3.9: log_communication, add_communication_response and filter_communications.
begin;
\ir fixtures/rls.psql
select plan(37);

delete from public.terms;

create function tests.comm_count(p_filters jsonb default '{}', p_extra jsonb default '{}',
                                 p_custom jsonb default '{}')
returns bigint
language sql stable
as $$
  select count(*) from public.filter_communications(p_filters, p_extra, p_custom)
$$;
create function tests.comm_found(p_key text, p_filters jsonb default '{}', p_extra jsonb default '{}')
returns boolean
language sql stable
as $$
  select exists (select 1 from public.filter_communications(p_filters, p_extra) f where f.id = tests.id(p_key))
$$;
grant execute on function tests.comm_count(jsonb, jsonb, jsonb), tests.comm_found(text, jsonb, jsonb)
  to authenticated;

insert into public.communication_statuses (label, kind) values ('Responded', 'responded');

-- log_communication: the whole record in one call -------------------------------------------

select tests.act_as('senator');
create temp table logged on commit drop as
select * from public.log_communication(jsonb_build_object(
  'contact_id', tests.id('con_1'),
  'channel_id', tests.id('channel:email'),
  'subject', 'Reading room hours',
  'summary', 'Asked about extending the reading room hours.',
  'status_id', tests.id('comm_status:awaiting'),
  'participants', jsonb_build_array(tests.id('member:executive'), tests.id('member:executive')),
  'commitments', jsonb_build_array(
    jsonb_build_object('party', 'external', 'description', 'Dean to reply', 'due_date', '2030-01-15'),
    jsonb_build_object('party', 'sga', 'description', 'Send the proposal')),
  'follow_up', jsonb_build_object('due_date', '2030-01-10'),
  'links', jsonb_build_array(jsonb_build_object('type', 'initiative', 'id', tests.id('ini_aa')))));
grant select on logged to authenticated;

select ok((select ref from logged) ~ '^COM-\d+$', 'logging a communication returns its reference');
select is((select responsible_member_id from public.communications where id = (select id from logged)),
  tests.id('member:senator'), 'the responsible member defaults to the caller');
select is((select department_id from public.communications where id = (select id from logged)),
  tests.id('dep_1'), 'the department fills in from the contact');
select is((select count(*) from public.communication_participants where communication_id = (select id from logged)),
  1::bigint, 'participants are saved once each');
select is((select count(*) from public.communication_commitments where communication_id = (select id from logged)),
  2::bigint, 'commitments of both parties are saved');
select is((select owner_id from public.tasks where id = (select task_id from logged)), tests.id('member:senator'),
  'the follow-up deadline creates a task for the responsible member');
select is((select due_date from public.tasks where id = (select task_id from logged)), date '2030-01-10',
  '...due on the deadline');
select is((select title from public.tasks where id = (select task_id from logged)), 'Follow up: Reading room hours',
  '...titled from the subject when no next action is named');
select is((select communication_id from public.tasks where id = (select task_id from logged)), (select id from logged),
  '...and linked to the communication');
select is((select count(*) from public.record_links_both
  where record_type = 'communication' and record_id = (select id from logged)
    and linked_type = 'initiative' and linked_id = tests.id('ini_aa')), 1::bigint,
  'links are saved and show from the communication');
select is((select count(*) from public.record_links_both
  where record_type = 'initiative' and record_id = tests.id('ini_aa')
    and linked_type = 'communication' and linked_id = (select id from logged)), 1::bigint,
  '...and from the other end');

-- A chosen time is read in SGA's time zone.
select tests.act_as('senator');
create temp table earlier on commit drop as
select * from public.log_communication(jsonb_build_object(
  'contact_id', tests.id('con_1'), 'channel_id', tests.id('channel:email'), 'subject', 'Earlier',
  'summary', 'Logged later.', 'status_id', tests.id('comm_status:awaiting'),
  'occurred_on', '2026-03-04', 'occurred_time', '14:30'));
grant select on earlier to authenticated;
select is((select to_char(c.occurred_at at time zone private.app_time_zone(), 'YYYY-MM-DD HH24:MI')
  from public.communications c where c.id = (select id from earlier)), '2026-03-04 14:30',
  'a chosen date and time are kept as SGA local time');

select throws_ok(format($f$select * from public.log_communication(jsonb_build_object(
  'contact_id', %L, 'channel_id', %L, 'subject', 'Closing', 'summary', 'Done.', 'status_id', %L))$f$,
  tests.id('con_1'), tests.id('channel:email'), tests.id('comm_status:closed')),
  'SG002', null, 'closing needs an outcome and closure notes');
select lives_ok(format($f$select * from public.log_communication(jsonb_build_object(
  'contact_id', %L, 'channel_id', %L, 'subject', 'Closing', 'summary', 'Done.', 'status_id', %L,
  'outcome', 'Hours extended', 'closure_notes', 'Confirmed by email.'))$f$,
  tests.id('con_1'), tests.id('channel:email'), tests.id('comm_status:closed')),
  '...and with both it closes');
select throws_ok(format($f$select * from public.log_communication(jsonb_build_object(
  'contact_id', %L, 'channel_id', %L, 'subject', '   ', 'summary', 'x', 'status_id', %L))$f$,
  tests.id('con_1'), tests.id('channel:email'), tests.id('comm_status:awaiting')),
  '23514', null, 'a blank subject is refused');

-- Nothing is half saved: a bad commitment rolls the communication back.
select throws_ok(format($f$select * from public.log_communication(jsonb_build_object(
  'contact_id', %L, 'channel_id', %L, 'subject', 'Atomic', 'summary', 'x', 'status_id', %L,
  'commitments', jsonb_build_array(jsonb_build_object('party', 'external', 'description', '  '))))$f$,
  tests.id('con_1'), tests.id('channel:email'), tests.id('comm_status:awaiting')),
  '23514', null, 'a blank commitment is refused');
select tests.act_as_owner();
select is((select count(*) from public.communications where subject = 'Atomic'), 0::bigint,
  '...and the communication is not left behind');

-- Who may log -------------------------------------------------------------------------------

select ok(tests.can_as('executive', format($f$select * from public.log_communication(jsonb_build_object(
  'contact_id', %L, 'channel_id', %L, 'subject', 'By an Executive', 'summary', 'x', 'status_id', %L))$f$,
  tests.id('con_1'), tests.id('channel:email'), tests.id('comm_status:awaiting'))),
  'an Executive logs a communication');
select ok(not tests.can_as('viewer', format($f$select * from public.log_communication(jsonb_build_object(
  'contact_id', %L, 'channel_id', %L, 'subject', 'By a Viewer', 'summary', 'x', 'status_id', %L))$f$,
  tests.id('con_1'), tests.id('channel:email'), tests.id('comm_status:awaiting'))),
  'a Viewer does not');
select ok(not has_function_privilege('anon', 'public.log_communication(jsonb)', 'execute'),
  'anon cannot call it');

-- Responses ---------------------------------------------------------------------------------

select tests.act_as('senator');
select is((select status_changed from public.add_communication_response(jsonb_build_object(
  'communication_id', (select id from logged), 'summary', 'The Dean agreed.',
  'responder_contact_id', tests.id('con_1'), 'mark_responded', true))), true,
  'a response can move an awaiting communication to responded');
select is((select s.kind::text from public.communications c join public.communication_statuses s on s.id = c.status_id
  where c.id = (select id from logged)), 'responded', '...and the status follows');
select is((select status_changed from public.add_communication_response(jsonb_build_object(
  'communication_id', (select id from logged), 'summary', 'And a second note.', 'responder_name', 'The Dean''s assistant',
  'mark_responded', true))), false, 'a communication that already responded keeps its status');
select is((select count(*) from public.communication_responses where communication_id = (select id from logged)),
  2::bigint, 'both responses are recorded');
select tests.act_as_owner();
select ok(not tests.can_as('senator', format($f$select * from public.add_communication_response(jsonb_build_object(
  'communication_id', %L, 'summary', 'Not mine'))$f$, tests.id('com_other'))),
  'a response cannot be added to someone else''s communication');

-- filter_communications ---------------------------------------------------------------------

select tests.act_as('viewer');
select is(tests.comm_count(jsonb_build_object('from', '2000-01-01')), (select count(*) from public.communications),
  'with a wide enough period every communication is listed');
select ok(not tests.comm_found('com_other', jsonb_build_object('from', '2000-01-01', 'to', '2000-12-31')),
  'the date range keeps only what occurred in it');
select is(tests.comm_count('{}', jsonb_build_object('q', 'reading room')), 1::bigint, 'search matches the subject');
select is(tests.comm_count('{}', jsonb_build_object('status', jsonb_build_array(tests.id('comm_status:closed')))),
  1::bigint, 'the communication status list narrows the log');
select is(tests.comm_count(jsonb_build_object('member', jsonb_build_array(tests.id('member:executive')))),
  (select count(*) from public.communications c
   where c.responsible_member_id = tests.id('member:executive')
      or exists (select 1 from public.communication_participants p
                 where p.communication_id = c.id and p.member_id = tests.id('member:executive'))),
  'member: the responsible member or a participant');
select ok(tests.comm_found('com_other', jsonb_build_object('contact', jsonb_build_array(tests.id('con_1')))),
  'stakeholder: the communication''s contact');
select tests.act_as_owner();

-- Committee: through a linked initiative, or the responsible member's affiliation ---------------

insert into public.record_links (a_type, a_id, b_type, b_id)
values ('initiative', tests.id('ini_aa'), 'communication', tests.id('com_other'));
select tests.act_as('viewer');
select ok(tests.comm_found('com_other', jsonb_build_object('committee', jsonb_build_array(tests.id('committee:aa')))),
  'committee: linked to an initiative of the committee');
select ok(tests.comm_found('com_own:committee_lead', jsonb_build_object('committee', jsonb_build_array(tests.id('committee:aa')))),
  '...or logged by a member affiliated with it');
select ok(not tests.comm_found('com_own:senator', jsonb_build_object('committee', jsonb_build_array(tests.id('committee:aa')))),
  '...but not one with neither');
select ok(not tests.comm_found('com_own:committee_lead', jsonb_build_object('committee', jsonb_build_array(tests.id('committee:ss')))),
  'another committee does not match');
select tests.act_as_owner();

-- Search text is literal: % and _ do not act as wildcards.
update public.communications set subject = '100% funded' where id = tests.id('com_own:senator');
update public.communications set subject = 'plain subject' where id = tests.id('com_own:viewer');
update public.communications set subject = 'zq_zq' where id = tests.id('com_own:executive');
update public.communications set subject = 'zqxzq' where id = tests.id('com_own:leadership');
select is(tests.comm_count('{}', jsonb_build_object('q', '%')), 1::bigint,
  'a percent sign in the search matches only subjects that contain one');
select is(tests.comm_count('{}', jsonb_build_object('q', 'zq_zq')), 1::bigint,
  'an underscore in the search matches only an underscore, not any character');

select * from finish();
rollback;
