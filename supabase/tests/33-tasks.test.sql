-- Task 3.5: tasks linked to an initiative or a communication are Upcoming for their owner
-- and become Overdue the day after their due date (app_today, America/New_York); visibility
-- of own versus everyone's items.
begin;
\ir fixtures/rls.psql
select plan(30);

-- Overdue is computed from app_today(): a task due 2026-11-05 is not overdue at 23:59 local
-- that day and is from 00:00 local the next day. (EST: UTC-5 after Nov 1.)
select is(private.app_today('2026-11-06T04:59:00Z'), '2026-11-05'::date, 'still Nov 5 at 23:59 in Baltimore');
select is(private.app_today('2026-11-06T05:00:00Z'), '2026-11-06'::date, 'Nov 6 from local midnight');

select tests.run_as('other', $$
  insert into public.tasks (title, owner_id, due_date, initiative_id)
  values ('Next action on initiative', tests.id('member:other'), '2026-11-05', tests.id('ini_aa'));
  insert into public.tasks (title, owner_id, due_date, communication_id)
  values ('Follow-up on communication', tests.id('member:other'), '2026-11-05', tests.id('com_other'))$$);

create function tests.task_lists(p_now timestamptz)
returns table (list text, n bigint) language sql as $$
  select case when t.due_date < private.app_today(p_now) then 'overdue' else 'upcoming' end, count(*)
  from public.tasks t
  where t.status = 'open' and t.title in ('Next action on initiative', 'Follow-up on communication')
    and t.owner_id = tests.id('member:other')
  group by 1
$$;

select is((select n from tests.task_lists('2026-11-06T04:59:00Z') where list = 'upcoming'), 2::bigint,
  'both linked tasks are Upcoming on the due date');
select is((select count(*) from tests.task_lists('2026-11-06T04:59:00Z') where list = 'overdue'), 0::bigint,
  'and none is Overdue');
select is((select n from tests.task_lists('2026-11-06T05:00:00Z') where list = 'overdue'), 2::bigint,
  'both are Overdue the day after');
select is((select count(*) from tests.task_lists('2026-11-06T05:00:00Z') where list = 'upcoming'), 0::bigint,
  'and none is Upcoming');

-- Own items for everyone, everyone's for Leadership; linked tasks are part of the record.
select is(tests.count_as('other', $$select count(*) from public.tasks where title = 'Standalone task of leadership'$$), 0::bigint,
  'a member cannot see another member''s standalone task');
select is(tests.count_as('leadership', $$select count(*) from public.tasks where title = 'Standalone task of other'$$), 1::bigint,
  'Leadership sees everyone''s tasks');
select is(tests.count_as('viewer', $$select count(*) from public.tasks where title = 'Next action on initiative'$$), 1::bigint,
  'a task linked to an initiative is visible on the record to everyone who can read it');

-- Task 16.5 (D12): next actions on a contact or a department. 'other' adds both for the executive.
select tests.run_as('other', $$
  insert into public.tasks (title, owner_id, due_date, contact_id)
  values ('Next action on contact', tests.id('member:executive'), '2026-11-05', tests.id('con_1'));
  insert into public.tasks (title, owner_id, due_date, department_id)
  values ('Next action on department', tests.id('member:executive'), '2026-11-05', tests.id('dep_1'))$$);

select is(tests.count_as(tier, $$select count(*) from public.tasks where title in ('Next action on contact', 'Next action on department')$$),
  2::bigint, tier || ' sees next actions on a contact and a department')
from unnest(array['viewer', 'executive', 'senator', 'committee_lead', 'leadership']) tier;
select is(tests.can_as(tier, format($$update public.tasks set details = 'x' where title = %L$$, title)),
  tier in ('executive', 'leadership', 'other'),
  tier || case when tier in ('executive', 'leadership', 'other') then ' may' else ' may not' end || ' edit: ' || title)
from unnest(array['viewer', 'executive', 'senator', 'committee_lead', 'leadership', 'other']) tier,
  unnest(array['Next action on contact', 'Next action on department']) title;
select ok(not tests.can_as('viewer', $$insert into public.tasks (title, owner_id, due_date, contact_id)
  values ('No', tests.id('member:viewer'), '2026-11-05', tests.id('con_1'))$$), 'a viewer can add none');

create function tests.filtered(p_filter jsonb) returns text[] language sql as $$
  select array(select t.title from public.filter_tasks(
    '{"from": "-infinity", "to": "infinity"}'::jsonb || p_filter) t
    where t.title like 'Next action on %' order by 1)
$$;
select is(tests.filtered(jsonb_build_object('department', jsonb_build_array(tests.id('dep_1')))),
  array['Next action on contact', 'Next action on department'],
  'the department filter matches a task on the department and on its contact');
select is(tests.filtered(jsonb_build_object('contact', jsonb_build_array(tests.id('con_1')))),
  array['Next action on contact'], 'the stakeholder filter matches a task on the contact');
select is(tests.filtered(jsonb_build_object('department', jsonb_build_array(gen_random_uuid()))),
  '{}'::text[], 'another department matches neither');

select * from finish();
rollback;
