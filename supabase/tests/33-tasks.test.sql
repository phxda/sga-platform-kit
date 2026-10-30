-- Task 3.5: tasks linked to an initiative or a communication are Upcoming for their owner
-- and become Overdue the day after their due date (app_today, America/New_York); visibility
-- of own versus everyone's items.
begin;
\ir fixtures/rls.psql
select plan(9);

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

select * from finish();
rollback;
