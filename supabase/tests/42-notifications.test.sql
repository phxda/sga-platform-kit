-- Task 5.1: notification events, idempotency, the actor is never told, preferences decide
-- email, recipients read only their own, and email delivery is service-role only.
begin;
\ir fixtures/rls.psql
select plan(40);

-- The fixture was built with no member behind the changes, so nobody was notified.
select is((select count(*) from public.notifications where event <> 'task_assigned' or title not like 'A task for %'),
  0::bigint, 'changes with no acting member (seeds, imports) notify nobody');

-- initiative_assigned --------------------------------------------------------------------
select tests.run_as('leadership', $$insert into public.initiative_owners (initiative_id, role, member_id)
  values (tests.id('ini_aa'), 'supporter', tests.id('member:senator'))$$);
select is((select count(*) from public.notifications
  where recipient_id = tests.id('member:senator') and event = 'initiative_assigned'), 1::bigint,
  'adding an owner notifies that member once');
select is((select url from public.notifications
  where recipient_id = tests.id('member:senator') and event = 'initiative_assigned'),
  '/initiatives/' || (select ref from public.initiatives where id = tests.id('ini_aa')),
  'and links to the initiative');
select is((select email_status::text from public.notifications
  where recipient_id = tests.id('member:senator') and event = 'initiative_assigned'), 'pending',
  'email defaults to on');
select is((select actor_id from public.notifications
  where recipient_id = tests.id('member:senator') and event = 'initiative_assigned'),
  tests.id('member:leadership'), 'the actor is recorded');

-- Editing the owner row or the initiative does not notify again.
select tests.run_as('leadership', $$update public.initiative_owners set role = 'lead'
  where initiative_id = tests.id('ini_aa') and member_id = tests.id('member:senator')$$);
select tests.run_as('leadership', $$update public.initiatives set notes = 'edited' where id = tests.id('ini_aa')$$);
select is((select count(*) from public.notifications
  where recipient_id = tests.id('member:senator') and event = 'initiative_assigned'), 1::bigint,
  'repeated edits create no duplicate');

-- A retry with the same dedupe key is a no-op.
select isnt(private.notify(tests.id('member:senator'), 'initiative_assigned', 't', null, '/x', 'initiative',
  tests.id('ini_aa'), null, 'owner:retry'), null::uuid, 'a new key creates the notification');
select is(private.notify(tests.id('member:senator'), 'initiative_assigned', 't', null, '/x', 'initiative',
  tests.id('ini_aa'), null, 'owner:retry'), null::uuid, 'the same key again returns nothing');
select is((select count(*) from public.notifications where dedupe_key = 'owner:retry'), 1::bigint,
  'so a retry leaves exactly one row');

-- The actor is never notified about their own action.
select tests.run_as('leadership', $$insert into public.initiative_owners (initiative_id, role, member_id)
  values (tests.id('ini_other'), 'supporter', tests.id('member:leadership'))$$);
select is((select count(*) from public.notifications where recipient_id = tests.id('member:leadership')
  and event = 'initiative_assigned'), 0::bigint, 'adding yourself notifies nobody');

-- A committee owner notifies that committee's leaders, not other committees' leaders.
select tests.run_as('leadership', $$insert into public.initiative_owners (initiative_id, role, committee_id)
  values (tests.id('ini_other'), 'supporter', tests.id('committee:ss'))$$);
select is((select count(*) from public.notifications where recipient_id = tests.id('member:lead_ss')
  and event = 'initiative_assigned'), 1::bigint, 'a committee owner notifies its vice chair');
select is((select count(*) from public.notifications where recipient_id = tests.id('member:committee_lead')
  and event = 'initiative_assigned'), 0::bigint, 'and not another committee''s chair');

-- task_assigned ---------------------------------------------------------------------------
select tests.run_as('leadership', $$insert into public.tasks (title, owner_id, due_date, initiative_id)
  values ('Draft the memo', tests.id('member:senator'), '2026-12-01', tests.id('ini_aa'))$$);
select is((select count(*) from public.notifications where recipient_id = tests.id('member:senator')
  and event = 'task_assigned' and title like '%Draft the memo'), 1::bigint, 'a new task notifies its owner');
select is((select body from public.notifications where recipient_id = tests.id('member:senator')
  and event = 'task_assigned' and title like '%Draft the memo'), 'Due Dec 1, 2026',
  'with an American date');
select is((select url from public.notifications where recipient_id = tests.id('member:senator')
  and event = 'task_assigned' and title like '%Draft the memo'),
  '/initiatives/' || (select ref from public.initiatives where id = tests.id('ini_aa')),
  'linking to the initiative the task belongs to');
select tests.run_as('leadership', $$update public.tasks set title = 'Draft the memo v2'
  where title = 'Draft the memo'$$);
select tests.run_as('leadership', $$update public.tasks set owner_id = tests.id('member:executive')
  where title = 'Draft the memo v2'$$);
select is((select count(*) from public.notifications where recipient_id = tests.id('member:executive')
  and event = 'task_assigned' and title like '%Draft the memo%'), 1::bigint, 'reassigning notifies the new owner');
select is((select count(*) from public.notifications where recipient_id = tests.id('member:senator')
  and event = 'task_assigned' and title like '%Draft the memo%'), 1::bigint,
  'and editing the title notified nobody again');
select tests.run_as('leadership', $$insert into public.tasks (title, owner_id, due_date)
  values ('My own task', tests.id('member:leadership'), '2026-12-01')$$);
select is((select count(*) from public.notifications where recipient_id = tests.id('member:leadership')
  and event = 'task_assigned' and title like '%My own task'), 0::bigint, 'assigning a task to yourself notifies nobody');
select is((select url from public.notifications where recipient_id = tests.id('member:executive')
  and event = 'task_assigned' and title like '%Draft the memo%'), '/initiatives/' || (select ref from public.initiatives where id = tests.id('ini_aa')),
  'a reassigned task links to its initiative');

-- Preference off: the in-app notification still exists, the email is skipped.
select tests.run_as('leadership', $$insert into public.tasks (title, owner_id, due_date)
  values ('Quiet task', tests.id('member:other'), '2026-12-01')$$);
select is((select email_status::text from public.notifications where recipient_id = tests.id('member:other')
  and event = 'task_assigned' and title like '%Quiet task'), 'skipped', 'email off for the event skips the email');
select is((select url from public.notifications where recipient_id = tests.id('member:other')
  and event = 'task_assigned' and title like '%Quiet task'), '/my-work', 'a standalone task links to My work');

-- update_requested --------------------------------------------------------------------------
select tests.run_as('leadership', $$insert into public.update_requests (initiative_id, message)
  values (tests.id('ini_aa'), 'Where do we stand?')$$);
select is((select count(*) from public.notifications where event = 'update_requested'
  and recipient_id = tests.id('member:other')), 1::bigint, 'a request notifies the initiative''s lead');
select is((select count(*) from public.notifications where event = 'update_requested'
  and recipient_id = tests.id('member:senator')), 1::bigint, 'including a member lead added later');
select is((select body from public.notifications where event = 'update_requested'
  and recipient_id = tests.id('member:other')), 'Where do we stand?', 'with the message');
select is((select count(*) from public.notifications where event = 'update_requested'
  and recipient_id = tests.id('member:leadership')), 0::bigint, 'and never the requester');
select tests.run_as('leadership', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_ss'))$$);
select is((select count(*) from public.notifications where event = 'update_requested'
  and recipient_id = tests.id('member:lead_ss')), 1::bigint, 'a committee-led initiative notifies the committee''s leaders');

-- initiative_status_changed ---------------------------------------------------------------
select tests.run_as('leadership', $$update public.initiatives set status_id = tests.id('status:active')
  where id = tests.id('ini_aa')$$);
select is((select count(*) from public.notifications where event = 'initiative_status_changed'
  and subject_id = tests.id('ini_aa')), 2::bigint, 'a status change notifies leads and supporters (other, senator)');
select tests.run_as('leadership', $$update public.initiatives set status_id = tests.id('status:active'), notes = 'again'
  where id = tests.id('ini_aa')$$);
select is((select count(*) from public.notifications where event = 'initiative_status_changed'
  and subject_id = tests.id('ini_aa')), 2::bigint, 'saving the same status again adds nothing');
select tests.run_as('other', $$update public.initiatives set status_id = tests.id('status:proposed')
  where id = tests.id('ini_aa')$$);
select is((select count(*) from public.notifications where event = 'initiative_status_changed'
  and subject_id = tests.id('ini_aa') and recipient_id = tests.id('member:other')), 1::bigint,
  'the member who changed it is not told (only the earlier one remains)');
select is((select count(*) from public.notifications where event = 'initiative_status_changed'
  and subject_id = tests.id('ini_aa') and recipient_id = tests.id('member:senator')), 2::bigint,
  'a second real change notifies again');

-- RLS and privileges ------------------------------------------------------------------------
select is(tests.count_as('senator', $$select count(*) from public.notifications where recipient_id <> tests.id('member:senator')$$),
  0::bigint, 'a member reads only their own notifications');
select ok(tests.can_as('senator', $$update public.notifications set read_at = now()
  where recipient_id = tests.id('member:senator')$$), 'and marks them read');
select ok(not tests.can_as('senator', $$update public.notifications set read_at = now()
  where recipient_id = tests.id('member:other')$$), 'but not another member''s');
select ok(not tests.can_as('leadership', $$select private.notify(tests.id('member:other'), 'escalated', 'x', null, '/')$$),
  'no member can call private.notify');
select ok(not tests.can_as('leadership', $$select * from public.claim_pending_emails(5)$$),
  'no member can claim emails');

-- Email delivery ----------------------------------------------------------------------------
create temp table claimed on commit drop as select * from public.claim_pending_emails(500);
select ok((select count(*) from claimed) > 0, 'pending emails can be claimed');
select is((select count(*) from claimed c join public.notifications n on n.id = c.id where n.email_status <> 'pending'),
  0::bigint, 'only pending ones');
select is((select count(*) from public.claim_pending_emails(500)), 0::bigint, 'a claimed email is not handed out twice');
create temp table one on commit drop as select id from claimed limit 1;
select public.record_email_result((select id from one), true);
select is((select email_status::text from public.notifications where id = (select id from one)), 'sent',
  'a delivered email is recorded as sent');
select public.record_email_result((select id from one), false, 'late failure');
select is((select email_status::text from public.notifications where id = (select id from one)), 'sent',
  'and a result is recorded once');
select * from finish();
rollback;
