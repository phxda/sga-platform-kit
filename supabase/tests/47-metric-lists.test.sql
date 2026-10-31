-- Task 6.2: the lists a dashboard card opens. public.metric_initiatives, metric_blockers,
-- metric_communications and metric_tasks return exactly the records public.metrics counts
-- for the same filters (so a card's count is the length of its list), for every list
-- metric, as Leadership, a Senator and a Viewer (row security decides what both see);
-- `blockers_open` as initiatives is the blockers' initiatives; grouped metrics need a group;
-- a key of another entity is refused; anon cannot execute.
begin;
\ir fixtures/rls.psql
select plan(47);

-- Something in every list: an overdue update, open blockers (one flagged), an initiative
-- with no owner, a completed one with an outcome, overdue follow-ups.
update public.initiatives set last_update_at = now() - interval '30 days' where id = tests.id('ini_aa');
update public.initiatives set last_update_at = now() - interval '20 days' where id = tests.id('ini_own:senator');
do $$ begin perform tests.add_initiative('ini_none', 'other', null); end $$;
update public.initiatives
set status_id = tests.id('status:done'), closed_at = now(), outcome_id = tests.id('outcome:success'),
    outcome_explanation = 'Done'
where id = tests.id('ini_other');
insert into public.blockers (initiative_id, description, needs_leadership_attention)
values (tests.id('ini_aa'), 'Needs the Provost', true),
       (tests.id('ini_aa'), 'Waiting on a room', false),
       (tests.id('ini_led:senator'), 'No budget yet', false);
update public.tasks set due_date = current_date - 3
where id in (tests.id('task_own:senator'), tests.id('task_other'), tests.id('task_linked'));

-- Helpers -----------------------------------------------------------------------------------

create function tests.set_of(variadic p_keys text[]) returns uuid[] language sql stable as $$
  select array(select tests.id(k) from unnest(p_keys) k order by 1)
$$;

-- A metric's ids as the actor (group null for scalars).
create function tests.mids(p_actor text, p_key text, p_group text default null) returns uuid[]
language plpgsql as $$
declare v uuid[];
begin
  perform tests.act_as(p_actor);
  select m.ids into v from public.metrics('{}', '{}', array[p_key]) m
  where m.group_key is not distinct from p_group;
  perform tests.act_as_owner();
  return coalesce(v, '{}');
end
$$;

-- The ids a list query returns as the actor, sorted.
create function tests.lids(p_actor text, p_sql text) returns uuid[]
language plpgsql as $$
declare v uuid[];
begin
  perform tests.act_as(p_actor);
  execute format('select array(select q.id from (%s) q order by q.id)', p_sql) into v;
  perform tests.act_as_owner();
  return v;
end
$$;

-- Initiative metrics -----------------------------------------------------------------------

select is(tests.lids(a, format('select * from public.metric_initiatives(%L)', k)), tests.mids(a, k),
          format('metric_initiatives(%s) is exactly what the metric counts, as %s', k, a))
from unnest(array['initiatives_total', 'initiatives_in_progress', 'initiatives_completed',
                  'roadblocks', 'overdue_updates', 'unowned']) k,
     unnest(array['leadership', 'senator']) a;

select is(tests.lids('viewer', format('select * from public.metric_initiatives(%L)', k)), tests.mids('viewer', k),
          format('...and as a Viewer (%s)', k))
from unnest(array['initiatives_total', 'overdue_updates', 'unowned']) k;

select ok(cardinality(tests.mids('leadership', k)) > 0, format('the fixture has %s to count', k))
from unnest(array['overdue_updates', 'unowned', 'initiatives_completed', 'roadblocks', 'blockers_open',
                  'communications_pending', 'followups_overdue']) k;

select is(tests.lids('leadership', 'select * from public.metric_initiatives(''blockers_open'')'),
          tests.set_of('ini_aa', 'ini_led:senator'),
          'blockers_open as initiatives: each initiative with an open blocker, once');

-- Grouped metrics: one list per group.
select is(tests.lids('leadership', format('select * from public.metric_initiatives(''status_distribution'', %L, %L, %L)',
                                           '{}', '{}', tests.id('status:proposed'))),
          tests.mids('leadership', 'status_distribution', tests.id('status:proposed')::text),
          'a status segment opens exactly the initiatives it counts');
select is(tests.lids('leadership', format('select * from public.metric_initiatives(''outcome_distribution'', %L, %L, %L)',
                                           '{}', '{}', tests.id('outcome:success'))),
          tests.set_of('ini_other'), 'an outcome bar opens the initiatives closed with that outcome');
select is(tests.lids('leadership', format('select * from public.metric_initiatives(''status_distribution'', %L, %L, %L)',
                                           '{}', '{}', tests.id('status:abandoned'))),
          '{}'::uuid[], 'a status nothing has opens an empty list');

-- The filters apply as they do to the card.
select is(tests.lids('leadership', format('select * from public.metric_initiatives(''overdue_updates'', %L)',
                                           jsonb_build_object('member', jsonb_build_array(tests.id('member:senator'))))),
          tests.set_of('ini_own:senator'), 'a member filter narrows the list as it narrows the card');

-- Blockers, communications, tasks -----------------------------------------------------------

select is(tests.lids(a, 'select * from public.metric_blockers()'), tests.mids(a, 'blockers_open'),
          format('metric_blockers is exactly the open blockers counted, as %s', a))
from unnest(array['leadership', 'senator', 'viewer']) a;

select is(tests.lids(a, format('select * from public.metric_communications(%L)', k)), tests.mids(a, k),
          format('metric_communications(%s) as %s', k, a))
from unnest(array['communications_active', 'communications_pending']) k,
     unnest(array['leadership', 'viewer']) a;

select is(tests.lids(a, format('select * from public.metric_tasks(%L)', k)), tests.mids(a, k),
          format('metric_tasks(%s) as %s', k, a))
from unnest(array['followups_overdue', 'followups_due_soon']) k,
     unnest(array['leadership', 'senator', 'viewer']) a;

select ok(cardinality(tests.mids('viewer', 'followups_overdue')) < cardinality(tests.mids('leadership', 'followups_overdue')),
          'a Viewer''s overdue follow-ups leave out the standalone tasks only Leadership can read');

-- Refusals ------------------------------------------------------------------------------------

select throws_ok($$select * from public.metric_initiatives('communications_active')$$, '22023', null,
                 'a key of another entity is refused');
select throws_ok($$select * from public.metric_initiatives('status_distribution')$$, '22023', null,
                 'a grouped metric needs a group');
select throws_ok($$select * from public.metric_initiatives('unowned', '{}', '{}', 'x')$$, '22023', null,
                 'a scalar metric takes no group');
select throws_ok($$select * from public.metric_communications('unowned')$$, '22023', null,
                 'metric_communications refuses an initiative key');
select throws_ok($$select * from public.metric_tasks('overdue_updates')$$, '22023', null,
                 'metric_tasks refuses an initiative key');
select ok(not has_function_privilege('anon', 'public.metric_initiatives(text, jsonb, jsonb, text, timestamptz)', 'execute')
          and not has_function_privilege('anon', 'public.metric_tasks(text, jsonb, jsonb, timestamptz)', 'execute'),
          'anon cannot execute the metric lists');

select * from finish();
rollback;
