-- Task 3.6: create_initiative, update_initiative and abandon_initiative (D2, D7). The RPCs
-- add no rights of their own beyond abandon's single rule: row security, the abandon guard
-- (SG008) and the outcome rule (SG001) decide, so these tests prove the RPCs route through
-- them and that the multi-row writes (owners) land together.
begin;
\ir fixtures/rls.psql
select plan(47);

create function tests.payload(p_title text, p_extra jsonb default '{}')
returns jsonb
language sql stable
as $$
  select jsonb_build_object(
    'title', p_title, 'description', 'Objectives for ' || p_title,
    'category_id', tests.id('category:other'), 'status_id', tests.id('status:proposed'),
    'target_date', (current_date + 45)::text
  ) || p_extra
$$;
grant execute on function tests.payload(text, jsonb) to authenticated;

-- Create (D2) ------------------------------------------------------------------------------

select tests.act_as('senator');
select id, ref from public.create_initiative(tests.payload('Created via RPC', jsonb_build_object(
  'lead', jsonb_build_object('kind', 'member', 'id', tests.id('member:senator')),
  'supporters', jsonb_build_array(jsonb_build_object('kind', 'committee', 'id', tests.id('committee:ss'))),
  'notes', 'Some notes', 'custom_fields', '{}'::jsonb)));
select tests.act_as_owner();

select is((select originating_member_id from public.initiatives where title = 'Created via RPC'),
  tests.id('member:senator'), 'the originator defaults to the signed-in member');
select matches((select ref from public.initiatives where title = 'Created via RPC'), '^INI-\d{4,}$',
  'the database assigns the readable ID');
select is((select count(*) from public.initiative_owners o join public.initiatives i on i.id = o.initiative_id
  where i.title = 'Created via RPC'), 2::bigint, 'the lead and the supporter are saved with the initiative');
select is((select o.member_id from public.initiative_owners o join public.initiatives i on i.id = o.initiative_id
  where i.title = 'Created via RPC' and o.role = 'lead'), tests.id('member:senator'), 'the lead is the chosen member');

select throws_ok($$select tests.run_as('executive', $q$select * from public.create_initiative(tests.payload('Exec idea',
  jsonb_build_object('lead', jsonb_build_object('kind', 'member', 'id', tests.id('member:executive')))))$q$)$$,
  '42501', null, 'the Executive tier cannot create (D2)');
select throws_ok($$select tests.run_as('viewer', $q$select * from public.create_initiative(tests.payload('Viewer idea',
  jsonb_build_object('lead', jsonb_build_object('kind', 'member', 'id', tests.id('member:viewer')))))$q$)$$,
  '42501', null, 'the Viewer tier cannot create');
select throws_ok($$select tests.run_as('senator', $q$select * from public.create_initiative(tests.payload('On behalf',
  jsonb_build_object('originating_member_id', tests.id('member:other'),
    'lead', jsonb_build_object('kind', 'member', 'id', tests.id('member:other')))))$q$)$$,
  '42501', null, 'a Senator cannot create in someone else''s name');
select lives_ok($$select tests.run_as('leadership', $q$select * from public.create_initiative(tests.payload('Leadership on behalf',
  jsonb_build_object('originating_member_id', tests.id('member:other'),
    'lead', jsonb_build_object('kind', 'member', 'id', tests.id('member:other')))))$q$)$$,
  'Leadership can record an initiative for another member');
select throws_ok($$select tests.run_as('senator', $q$select * from public.create_initiative(tests.payload('No lead'))$q$)$$,
  '22023', null, 'a lead is required');
select is((select count(*) from public.initiatives where title in ('Exec idea', 'Viewer idea', 'On behalf', 'No lead')),
  0::bigint, 'a rejected create leaves nothing behind');

-- Update ---------------------------------------------------------------------------------------

select tests.act_as('senator');
select id, ref from public.update_initiative(jsonb_build_object(
  'id', (select id from public.initiatives where title = 'Created via RPC'),
  'title', 'Renamed via RPC',
  'lead', jsonb_build_object('kind', 'member', 'id', tests.id('member:senator')),
  'supporters', jsonb_build_array(jsonb_build_object('kind', 'member', 'id', tests.id('member:other')))));
select tests.act_as_owner();

select is((select count(*) from public.initiatives where title = 'Renamed via RPC'), 1::bigint,
  'the originator edits their initiative');
select is((select count(*) from public.initiative_owners o join public.initiatives i on i.id = o.initiative_id
  where i.title = 'Renamed via RPC' and o.committee_id is not null), 0::bigint, 'a supporter left off the list is removed');
select is((select o.member_id from public.initiative_owners o join public.initiatives i on i.id = o.initiative_id
  where i.title = 'Renamed via RPC' and o.role = 'supporter'), tests.id('member:other'), 'a new supporter is added');

-- Swapping lead and supporter keeps both people (no unique violation).
select tests.act_as('senator');
select id, ref from public.update_initiative(jsonb_build_object(
  'id', (select id from public.initiatives where title = 'Renamed via RPC'),
  'lead', jsonb_build_object('kind', 'member', 'id', tests.id('member:other')),
  'supporters', jsonb_build_array(jsonb_build_object('kind', 'member', 'id', tests.id('member:senator')))));
select tests.act_as_owner();
select is((select o.member_id from public.initiative_owners o join public.initiatives i on i.id = o.initiative_id
  where i.title = 'Renamed via RPC' and o.role = 'lead'), tests.id('member:other'), 'lead and supporter can swap places');

select throws_ok($$select tests.run_as('viewer', $q$select * from public.update_initiative(jsonb_build_object(
  'id', (select id from public.initiatives where title = 'Renamed via RPC'), 'title', 'Hijacked'))$q$)$$,
  'P0002', null, 'someone who cannot edit gets "not found", not a change');
select is((select count(*) from public.initiatives where title = 'Hijacked'), 0::bigint, '...and nothing changed');

-- Completing needs an outcome and an explanation (SG001).
select throws_ok($$select tests.run_as('senator', $q$select * from public.update_initiative(jsonb_build_object(
  'id', tests.id('ini_own:senator'), 'status_id', tests.id('status:done')))$q$)$$,
  'SG001', null, 'moving to Completed without an outcome is refused');
select lives_ok($$select tests.run_as('senator', $q$select * from public.update_initiative(jsonb_build_object(
  'id', tests.id('ini_own:senator'), 'status_id', tests.id('status:done'),
  'outcome_id', tests.id('outcome:success'), 'outcome_explanation', 'Delivered on time'))$q$)$$,
  'with an outcome and explanation it completes');
select isnt((select closed_at from public.initiatives where id = tests.id('ini_own:senator')), null,
  'a completed initiative is closed');

-- Abandon (D7) ---------------------------------------------------------------------------------

select throws_ok($$select tests.run_as('senator', $q$select * from public.abandon_initiative(
  tests.id('ini_other'), tests.id('outcome:useful'), 'Not mine to stop')$q$)$$,
  'SG008', null, 'a Senator cannot abandon someone else''s initiative');
select throws_ok($$select tests.run_as('senator', $q$select * from public.abandon_initiative(
  tests.id('ini_led:senator'), tests.id('outcome:useful'), 'I only lead it')$q$)$$,
  'SG008', null, 'nor one they lead but did not originate');
select throws_ok($$select tests.run_as('executive', $q$select * from public.abandon_initiative(
  tests.id('ini_own:executive'), tests.id('outcome:useful'), 'x')$q$)$$,
  'SG008', null, 'the Executive tier cannot abandon');
-- A reason is required; the originator's abandon keeps the record, marked Abandoned.
select throws_ok($$select tests.run_as('senator', $q$select * from public.abandon_initiative(
  (select id from public.initiatives where title = 'Renamed via RPC'), tests.id('outcome:useful'), '   ')$q$)$$,
  '22023', null, 'abandoning needs a reason');
select throws_ok($$select tests.run_as('senator', $q$select * from public.abandon_initiative(
  (select id from public.initiatives where title = 'Renamed via RPC'), null, 'No longer needed')$q$)$$,
  '22023', null, 'and an outcome');

select tests.act_as('senator');
select id, ref from public.abandon_initiative(
  (select id from public.initiatives where title = 'Renamed via RPC'), tests.id('outcome:useful'), '  Priorities changed  ');
select tests.act_as_owner();

select is((select s.kind::text from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
  where i.title = 'Renamed via RPC'), 'discontinued', 'the originator''s initiative is now Abandoned / Discontinued');
select is((select outcome_explanation from public.initiatives where title = 'Renamed via RPC'), 'Priorities changed',
  'the reason is kept as the explanation');
select is((select outcome_id from public.initiatives where title = 'Renamed via RPC'), tests.id('outcome:useful'),
  'with the chosen outcome');
select isnt((select closed_at from public.initiatives where title = 'Renamed via RPC'), null, 'and it is closed');
select is((select count(*) from public.initiatives where title = 'Renamed via RPC'), 1::bigint, 'the record is still there');
select throws_ok($$select tests.run_as('senator', $q$select * from public.abandon_initiative(
  (select id from public.initiatives where title = 'Renamed via RPC'), tests.id('outcome:useful'), 'Again')$q$)$$,
  '22023', null, 'abandoning twice is refused');
select throws_ok($$select tests.run_as('senator', $q$select * from public.abandon_initiative(
  tests.id('ini_own:senator'), tests.id('outcome:useful'), 'Already done')$q$)$$,
  '22023', null, 'a completed initiative cannot be abandoned');
select lives_ok($$select tests.run_as('leadership', $q$select * from public.abandon_initiative(
  tests.id('ini_other'), tests.id('outcome:useful'), 'Leadership decision')$q$)$$,
  'Leadership abandons any initiative');
select throws_ok($$select tests.run_as('leadership', $q$select * from public.abandon_initiative(
  gen_random_uuid(), tests.id('outcome:useful'), 'Nothing here')$q$)$$,
  'P0002', null, 'an unknown initiative is not found');

-- Task 16.9 (D13): abandoning cancels open next actions, whoever owns them and by any route.
create function tests.with_tasks(p_title text) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.initiatives (title, description, originating_member_id, created_by, category_id, status_id, target_date)
  values (p_title, 'Objectives', tests.id('member:senator'), tests.id('member:senator'), tests.id('category:other'),
          tests.id('status:proposed'), current_date + 60) returning id into v_id;
  insert into public.tasks (title, owner_id, created_by, due_date, initiative_id, status)
  values ('Open', tests.id('member:other'), tests.id('member:other'), current_date + 7, v_id, 'open'),
         ('Finished', tests.id('member:other'), tests.id('member:other'), current_date + 7, v_id, 'done');
  insert into public.blockers (initiative_id, description) values (v_id, 'No room');
  return tests.put(p_title, v_id);
end
$$;
create function tests.task_states(p_title text) returns text language sql as $$
  select string_agg(title || ' ' || status, ', ' order by title) from public.tasks where initiative_id = tests.id(p_title)
$$;
create function tests.counts_blocker(p_title text) returns boolean language sql as $$
  select exists (select 1 from public.metrics('{"from": "2000-01-01", "to": "2100-01-01"}', '{}', array['blockers_open']) m
    join public.blockers b on b.id = any (m.ids) where b.initiative_id = tests.id(p_title))
$$;
select tests.with_tasks(t) from unnest(array['By dialog', 'By status', 'Completed one']) t;
select ok(tests.counts_blocker('By dialog'), 'a blocker on an open initiative counts');

select tests.run_as('senator', $$select * from public.abandon_initiative(
  tests.id('By dialog'), tests.id('outcome:useful'), 'Stopping')$$);
select is(tests.task_states('By dialog'), 'Finished done, Open cancelled',
  'the originator''s Abandon cancels someone else''s open next action and leaves finished ones');
select ok(not tests.counts_blocker('By dialog'), 'its blocker no longer counts');
select is((select count(*) from public.blockers where initiative_id = tests.id('By dialog') and resolved_at is null), 1::bigint,
  'but stays on the record as it was');
select is((select closed_by from public.tasks where initiative_id = tests.id('By dialog') and status = 'cancelled'),
  tests.id('member:senator'), 'the cancellation names who abandoned it');

select tests.run_as('leadership', $$update public.initiatives set status_id = tests.id('status:abandoned'),
  outcome_id = tests.id('outcome:useful'), outcome_explanation = 'Stopping' where id = tests.id('By status')$$);
select is(tests.task_states('By status'), 'Finished done, Open cancelled', 'so does the status field');
select tests.run_as('leadership', $$update public.initiatives set status_id = tests.id('status:proposed')
  where id = tests.id('By status')$$);
select is(tests.task_states('By status'), 'Finished done, Open cancelled', 'reopening does not restore them');
select ok(tests.counts_blocker('By status'), 'and its blocker counts again');

select tests.run_as('leadership', $$update public.initiatives set status_id = tests.id('status:done'),
  outcome_id = tests.id('outcome:useful'), outcome_explanation = 'Finished' where id = tests.id('Completed one')$$);
select is(tests.task_states('Completed one'), 'Finished done, Open open', 'completing cancels nothing');
select ok(not tests.counts_blocker('Completed one'), 'but its blocker no longer counts');
select ok(not has_function_privilege('authenticated', 'private.cancel_open_tasks()', 'execute'),
  'nobody calls the trigger function directly');

-- Nothing is hard-deleted (D7): no route removes an initiative.
select ok(not tests.can_as('senator', $$delete from public.initiatives where id = tests.id('ini_own:senator')$$),
  'a Senator cannot delete an initiative');
select ok(not tests.can_as('leadership', $$delete from public.initiatives where id = tests.id('ini_own:senator')$$),
  'nor can Leadership');
select ok(not has_function_privilege('anon', 'public.create_initiative(jsonb)', 'execute'), 'anon cannot call the RPCs');

select * from finish();
rollback;
