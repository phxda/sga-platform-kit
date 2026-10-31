-- Task 5.3: "Request update". Who may ask (private.can_request_update: Leadership, or a
-- Committee Lead for an initiative in a committee they lead), and the resolution trigger on
-- progress_updates: the next post on an initiative resolves its pending requests, nothing
-- else, and a second post changes nothing already resolved.
begin;
\ir fixtures/rls.psql
select plan(22);

-- Who may ask ----------------------------------------------------------------------------------

select ok(tests.can_as('leadership', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_ss'))$$), 'Leadership may request an update on any initiative');
select ok(tests.can_as('committee_lead', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_aa'))$$), 'a Committee Lead may request an update on an initiative in their committee');
select ok(tests.can_as('lead_ss', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_ss'))$$), 'the Vice Chair of Student Services may request on a Student Services initiative');
select ok(not tests.can_as('committee_lead', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_ss'))$$), 'a Committee Lead of another committee may not');
select ok(tests.owner_can('committee_lead', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_ss'))$$), '...and the refusal is real: the same insert succeeds with RLS bypassed');
select ok(not tests.can_as('senator', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_own:senator'))$$), 'a Senator may not, even on their own initiative');
select ok(not tests.can_as('senator', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_aa'))$$), 'nor a Senator on someone else''s initiative');
select ok(tests.owner_can('senator', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_aa'))$$), '...the control: the same insert succeeds with RLS bypassed');
select ok(not tests.can_as('executive', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_aa'))$$), 'an Executive may not');
select ok(not tests.can_as('viewer', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_aa'))$$), 'nor a Viewer');

-- Requesting is recorded for the signed-in member, with the note ------------------------------

select tests.run_as('leadership', $$insert into public.update_requests (initiative_id, message)
  values (tests.id('ini_aa'), 'Where do we stand?')$$);
select is((select requested_by from public.update_requests where message = 'Where do we stand?'),
  tests.id('member:leadership'), 'the request is recorded as the signed-in member''s');

-- One pending request per person per initiative -------------------------------------------------

select throws_ok($$select tests.run_as('leadership', $q$insert into public.update_requests (initiative_id)
  values (tests.id('ini_aa'))$q$)$$, '23505', null, 'a second pending request from the same person is refused');
select tests.run_as('committee_lead', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_aa'))$$);
select tests.run_as('leadership', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_ss'))$$);

select is((select count(*) from public.update_requests where initiative_id = tests.id('ini_aa')
  and resolved_at is null), 2::bigint, 'two pending requests on the initiative before any update');

-- Resolution by the next progress update ------------------------------------------------------

select tests.act_as('other');
select id from public.post_progress_update(jsonb_build_object('initiative_id', tests.id('ini_aa'),
  'body', 'Funding confirmed by the dean.'));
select tests.act_as_owner();
select tests.put('upd:first', (select id from public.progress_updates
  where initiative_id = tests.id('ini_aa') and body = 'Funding confirmed by the dean.'));

select is((select count(*) from public.update_requests where initiative_id = tests.id('ini_aa')
  and resolved_at is null), 0::bigint, 'posting an update resolves every pending request on that initiative');
select is((select count(*) from public.update_requests where initiative_id = tests.id('ini_aa')
  and resolved_by_update_id = tests.id('upd:first') and resolved_at is not null), 2::bigint,
  '...and points each one at the update that resolved it');
select is((select count(*) from public.update_requests where initiative_id = tests.id('ini_ss')
  and resolved_at is null), 1::bigint, 'a request on another initiative is not resolved');

-- A request made after an update waits for the next one ----------------------------------------

select tests.run_as('leadership', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_aa'))$$);
select is((select count(*) from public.update_requests where initiative_id = tests.id('ini_aa')
  and resolved_at is null), 1::bigint, 'a new request on the same initiative is pending');

select tests.act_as('other');
select id from public.post_progress_update(jsonb_build_object('initiative_id', tests.id('ini_aa'),
  'body', 'Room booked for the forum.'));
select tests.act_as_owner();
select tests.put('upd:second', (select id from public.progress_updates
  where initiative_id = tests.id('ini_aa') and body = 'Room booked for the forum.'));

select is((select count(*) from public.update_requests where initiative_id = tests.id('ini_aa')
  and resolved_by_update_id = tests.id('upd:second')), 1::bigint, 'the next update resolves it');

-- A second post does nothing extra -------------------------------------------------------------

select is((select count(*) from public.update_requests where initiative_id = tests.id('ini_aa')
  and resolved_by_update_id = tests.id('upd:first')), 2::bigint,
  'earlier resolutions keep pointing at the update that resolved them');
select is((select count(*) from public.update_requests where initiative_id = tests.id('ini_aa')), 3::bigint,
  'a post creates no requests');
select is((select count(*) from public.update_requests where initiative_id = tests.id('ini_ss')
  and resolved_at is null), 1::bigint, 'the other initiative is still waiting after two posts');

-- Requests are resolved by the system only (the trigger), not by clients ----------------------

select ok(not tests.can_as('leadership', $$update public.update_requests set resolved_at = now()
  where initiative_id = tests.id('ini_ss')$$), 'clients cannot resolve a request by hand');

select * from finish();
rollback;
