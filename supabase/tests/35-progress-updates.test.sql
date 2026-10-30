-- Task 3.7: post_progress_update, the initiative page's "Post update" composer. One call saves
-- the update, the new progress summary, an optional status change and an optional next
-- action. It adds no rights of its own: row security decides who may post, the outcome rule
-- (SG001) and the abandon guard (SG008, D7) still hold when the status changes this way.
begin;
\ir fixtures/rls.psql
select plan(24);

create function tests.update_payload(p_initiative text, p_body text, p_extra jsonb default '{}')
returns jsonb
language sql stable
as $$
  select jsonb_build_object('initiative_id', tests.id(p_initiative), 'body', p_body) || p_extra
$$;
grant execute on function tests.update_payload(text, text, jsonb) to authenticated;

-- An old update clock, so moving it forward is visible inside this transaction.
update public.initiatives set last_update_at = now() - interval '20 days'
where id = tests.id('ini_own:senator');

-- A routine update -------------------------------------------------------------------------

select tests.act_as('senator');
select id, ref from public.post_progress_update(tests.update_payload('ini_own:senator',
  '  Met the library; they agree in principle.  '));
select tests.act_as_owner();

select is((select progress_summary from public.initiatives where id = tests.id('ini_own:senator')),
  'Met the library; they agree in principle.', 'the update becomes the progress summary');
select is((select count(*) from public.progress_updates where initiative_id = tests.id('ini_own:senator')),
  1::bigint, 'a progress update row is saved');
select is((select author_id from public.progress_updates where initiative_id = tests.id('ini_own:senator')),
  tests.id('member:senator'), 'authored by the signed-in member');
select is((select status_id from public.progress_updates where initiative_id = tests.id('ini_own:senator')),
  null, 'an update that keeps the status records no status');
select ok((select last_update_at > now() - interval '1 minute' from public.initiatives
  where id = tests.id('ini_own:senator')), 'the overdue clock (last_update_at) moves forward');

-- With a status change and a next action -----------------------------------------------------

select tests.act_as('senator');
select id, ref from public.post_progress_update(tests.update_payload('ini_own:senator', 'Work has started.',
  jsonb_build_object('status_id', tests.id('status:active'),
    'next_action', jsonb_build_object('title', 'Draft the survey', 'owner_id', tests.id('member:other'),
      'due_date', (current_date + 7)::text))));
select tests.act_as_owner();

select is((select status_id from public.initiatives where id = tests.id('ini_own:senator')),
  tests.id('status:active'), 'the status changes with the update');
select is((select status_id from public.progress_updates where initiative_id = tests.id('ini_own:senator')
  and body = 'Work has started.'), tests.id('status:active'), 'the update records the status it set');
select is((select count(*) from public.tasks where initiative_id = tests.id('ini_own:senator')
  and title = 'Draft the survey' and owner_id = tests.id('member:other') and due_date = current_date + 7
  and status = 'open'), 1::bigint, 'the next action is saved as an open task on the initiative');
select is((select count(*) from public.audit_log where entity_id = tests.id('ini_own:senator')
  and field = 'status_id' and old_display = 'Proposed' and new_display = 'In Progress'
  and actor_id = tests.id('member:senator')), 1::bigint, 'the status change reaches the changelog with its actor');

-- Completing through an update needs an outcome (SG001) -----------------------------------------

select throws_ok($$select tests.run_as('senator', $q$select * from public.post_progress_update(
  tests.update_payload('ini_own:senator', 'Done!', jsonb_build_object('status_id', tests.id('status:done'))))$q$)$$,
  'SG001', null, 'completing without an outcome is refused');
select lives_ok($$select tests.run_as('senator', $q$select * from public.post_progress_update(
  tests.update_payload('ini_led:senator', 'Delivered.', jsonb_build_object('status_id', tests.id('status:done'),
    'outcome_id', tests.id('outcome:success'), 'outcome_explanation', 'Hours extended for finals.')))$q$)$$,
  'a lead completes with an outcome and explanation (completing needs only edit rights)');
select is((select outcome_explanation from public.initiatives where id = tests.id('ini_led:senator')),
  'Hours extended for finals.', 'the outcome explanation is saved');

-- The abandon rule (D7) holds on this route ----------------------------------------------------

select throws_ok($$select tests.run_as('committee_lead', $q$select * from public.post_progress_update(
  tests.update_payload('ini_led:committee_lead', 'Stopping this.', jsonb_build_object(
    'status_id', tests.id('status:abandoned'), 'outcome_id', tests.id('outcome:useful'),
    'outcome_explanation', 'No longer needed.')))$q$)$$,
  'SG008', null, 'a lead who did not originate it cannot abandon it by posting an update');
select is((select count(*) from public.progress_updates where initiative_id = tests.id('ini_led:committee_lead')),
  0::bigint, '...and the refused update leaves nothing behind');
select isnt((select private.initiative_status_kind(status_id)::text from public.initiatives
  where id = tests.id('ini_led:committee_lead')), 'discontinued', '...and the status is unchanged');
select lives_ok($$select tests.run_as('senator', $q$select * from public.post_progress_update(
  tests.update_payload('ini_led:senator', 'Reopening.', jsonb_build_object('status_id', tests.id('status:active'))))$q$)$$,
  'a lead may reopen a completed initiative (only discontinued needs abandon rights)');
select lives_ok($$select tests.run_as('senator', $q$select * from public.post_progress_update(
  tests.update_payload('ini_own:senator', 'Stopping; the venue withdrew.', jsonb_build_object(
    'status_id', tests.id('status:abandoned'), 'outcome_id', tests.id('outcome:useful'),
    'outcome_explanation', 'The venue withdrew.')))$q$)$$,
  'the originator may abandon by posting an update');

-- Who may post ---------------------------------------------------------------------------------

select throws_ok($$select tests.run_as('executive', $q$select * from public.post_progress_update(
  tests.update_payload('ini_own:executive', 'An update'))$q$)$$,
  '42501', null, 'the Executive tier cannot post updates, even on an initiative they lead');
select throws_ok($$select tests.run_as('viewer', $q$select * from public.post_progress_update(
  tests.update_payload('ini_own:viewer', 'An update'))$q$)$$,
  '42501', null, 'nor can the Viewer tier');
select throws_ok($$select tests.run_as('senator', $q$select * from public.post_progress_update(
  tests.update_payload('ini_other', 'Not mine'))$q$)$$,
  '42501', null, 'a Senator cannot post to an initiative they neither started nor own');
select lives_ok($$select tests.run_as('committee_lead', $q$select * from public.post_progress_update(
  tests.update_payload('ini_aa', 'Committee check-in.'))$q$)$$,
  'a Committee Lead posts to their committee''s initiative');
select throws_ok($$select tests.run_as('senator', $q$select * from public.post_progress_update(
  tests.update_payload('ini_own:senator', '   '))$q$)$$,
  '22023', null, 'an update needs some text');
select throws_ok($$select tests.run_as('senator', $q$select * from public.post_progress_update(
  jsonb_build_object('initiative_id', gen_random_uuid(), 'body', 'Hello'))$q$)$$,
  'P0002', null, 'an unknown initiative is not found');
select ok(not has_function_privilege('anon', 'public.post_progress_update(jsonb)', 'execute'),
  'anon cannot call it');

select * from finish();
rollback;
