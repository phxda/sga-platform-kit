-- Task 3.12: public.outreach_brief, the "Before you reach out" panel.
begin;
\ir fixtures/rls.psql
select plan(26);

delete from public.terms;

-- A response, an open and a fulfilled commitment, an initiative link and a participant on
-- the fixture communication with the senator's contact.
insert into public.communication_responses (communication_id, responder_contact_id, summary, received_at)
values (tests.id('com_own:senator'), tests.id('con_1'), 'Dana will look at the hours.', now() - interval '2 days'),
       (tests.id('com_own:senator'), tests.id('con_1'), 'Older reply.', now() - interval '9 days');
insert into public.communication_commitments (communication_id, party, description, due_date, status)
values (tests.id('com_own:senator'), 'external', 'Dana to send the cost estimate', current_date - 3, 'open'),
       (tests.id('com_own:senator'), 'sga', 'SGA to send the proposal', current_date + 5, 'open'),
       (tests.id('com_own:senator'), 'sga', 'Already sent the agenda', current_date - 10, 'fulfilled');
insert into public.record_links (a_type, a_id, b_type, b_id)
values ('initiative', tests.id('ini_aa'), 'communication', tests.id('com_own:senator'));
insert into public.communication_participants (communication_id, member_id)
values (tests.id('com_own:senator'), tests.id('member:executive'));

select tests.act_as('viewer');
create temp table viewer_brief on commit drop as
select public.outreach_brief(tests.id('con_1'), null) as b;
create temp table viewer_dep_brief on commit drop as
select public.outreach_brief(null, tests.id('dep_1')) as b;
select tests.act_as_owner();

select is((select b #>> '{subject,name}' from viewer_brief), 'Dana Dean', 'a contact brief names the contact');
select is((select b #>> '{subject,departmentName}' from viewer_brief), 'Office of the Dean', '...and the department');
select is((select (b ->> 'communicationCount')::int from viewer_brief),
  (select count(*)::int from public.communications where contact_id = tests.id('con_1')),
  '...counts the communications with the contact');
select ok(exists (select 1 from viewer_brief, jsonb_array_elements(b -> 'members') m
  where m ->> 'memberId' = tests.id('member:senator')::text),
  'it lists the SGA members who talked to them');
select ok(exists (select 1 from viewer_brief, jsonb_array_elements(b -> 'members') m
  where m ->> 'memberId' = tests.id('member:executive')::text),
  '...participants as well as responsible members');
select ok(exists (select 1 from viewer_brief, jsonb_array_elements(b -> 'members') m
  where m ->> 'memberId' = tests.id('member:other')::text and m -> 'roles' ? 'Relationship owner'),
  '...with the relationship role label of those who own the relationship');
select ok(exists (select 1 from viewer_brief, jsonb_array_elements(b -> 'members') m
  where m ->> 'memberId' = tests.id('member:committee_lead')::text
    and m -> 'roles' ? 'Committee Chair, Academic Affairs'),
  '...and their current positions');
select is((select b #>> '{latestResponse,summary}' from viewer_brief), 'Dana will look at the hours.',
  'the latest response is the most recent one');
select is((select jsonb_array_length(b -> 'commitments') from viewer_brief), 2,
  'only open commitments are listed');
select is((select (b #>> '{commitments,0,overdue}')::boolean from viewer_brief), true,
  '...the one past due first, marked overdue');
select is((select (b #>> '{commitments,1,overdue}')::boolean from viewer_brief), false, '...and one not yet due');
select is((select b ->> 'commitmentTotal' from viewer_brief), '2', '...with the open total');
select is((select jsonb_array_length(b -> 'initiatives') from viewer_brief), 1,
  'initiatives linked to its communications appear');
select is((select jsonb_array_length(b -> 'owners') from viewer_brief), 1,
  'a contact shows the department''s relationship owner');
select is((select (b #>> '{owners,0,inherited}')::boolean from viewer_brief), true, '...marked as inherited');
select is((select jsonb_array_length(b -> 'topics') from viewer_brief), 5,
  'topics are the latest distinct subjects, at most five');
select is((select b #>> '{subject,kind}' from viewer_dep_brief), 'department', 'a department brief works the same way');
select is((select (b ->> 'communicationCount')::int from viewer_dep_brief),
  (select count(*)::int from public.communications where department_id = tests.id('dep_1')),
  '...over the department''s communications');
select is((select b -> 'owners' -> 0 ->> 'inherited' from viewer_dep_brief), 'false',
  '...where its owner is its own');

select is(public.outreach_brief('00000000-0000-0000-0000-000000000000', null), null,
  'a record that does not exist gives null');
select throws_ok($$select public.outreach_brief(null, null)$$, '22023', null, 'one of contact or department is required');
select ok(not has_function_privilege('anon', 'public.outreach_brief(uuid, uuid)', 'execute'), 'anon cannot call it');

-- No scan cap: the count and the open commitments cover every communication ---------------------
insert into public.contacts (full_name, department_id, created_by)
values ('Long History Contact', tests.id('dep_1'), tests.id('member:other'));
insert into public.communications (responsible_member_id, created_by, contact_id, channel_id, subject,
                                   summary, status_id, occurred_at)
select tests.id('member:senator'), tests.id('member:senator'),
       (select id from public.contacts where full_name = 'Long History Contact'),
       tests.id('channel:email'), 'Long history ' || g, 'Summary',
       tests.id('comm_status:awaiting'), now() - (g || ' hours')::interval
from generate_series(1, 230) g;
insert into public.communication_commitments (communication_id, party, description, status)
select id, 'sga', 'Oldest open commitment', 'open'
from public.communications where subject = 'Long history 230';
insert into public.communication_commitments (communication_id, party, description, status)
select id, 'external', 'Newest open commitment', 'open'
from public.communications where subject = 'Long history 1';
select tests.act_as('viewer');
create temp table long_brief on commit drop as
select public.outreach_brief((select id from public.contacts where full_name = 'Long History Contact'), null) as b;
select tests.act_as_owner();
select is((select (b ->> 'communicationCount')::int from long_brief), 230,
  'the communication count is the true total, past 200');
select is((select (b ->> 'commitmentTotal')::int from long_brief), 2,
  '...and open commitments on the oldest communications are not dropped');
select ok(exists (select 1 from long_brief, jsonb_array_elements(b -> 'commitments') c
  where c ->> 'description' = 'Oldest open commitment'), '...they are listed');
select is((select m ->> 'communicationCount' from long_brief, jsonb_array_elements(b -> 'members') m
  where m ->> 'memberId' = tests.id('member:senator')::text), '230',
  '...and members are counted over all of them');

select * from finish();
rollback;
