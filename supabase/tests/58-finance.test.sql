-- Task 11.1: the finance tracker's schema, access and audit trail (ARCHITECTURE.md 5.2,
-- 5.3 and the finance tables in 3.3).
--
-- finance_access belongs to Leadership and to members holding a current position in the
-- Finance committee, of any tier. Part 1 runs every operation on every finance table as
-- each tier's member without a Finance position (the shared fixture's viewer, executive,
-- senator, committee_lead and leadership) and as members with one: fin_viewer, fin_executive
-- and fin_senator hold Viewer-, Executive- and Senator-tier positions affiliated with
-- Finance, fin_lead chairs it. fin_ended chaired it until yesterday and fin_roster is on its
-- roster without a position: neither has access. Each "no" has a control that runs the
-- same statement as postgres (RLS bypassed), so none passes because the statement is broken.
-- Part 2 covers the rules: refs, the outcome-note guard, the actions log moving the status,
-- the status list, the changelog and access following positions immediately.
begin;
\ir fixtures/rls.psql

do $fixture$
declare
  v_id uuid;
begin
  insert into public.committees (name, slug, kind) values ('Finance', 'finance', 'standing') returning id into v_id;
  perform tests.put('committee:fin', v_id);

  insert into public.positions (name, position_group, tier, committee_id)
    values ('Finance Advisor', 'advisor', 'viewer', tests.id('committee:fin')) returning id into v_id;
  perform tests.put('position:fin_advisor', v_id);
  insert into public.positions (name, position_group, tier, committee_id)
    values ('Finance Clerk', 'executive', 'executive', tests.id('committee:fin')) returning id into v_id;
  perform tests.put('position:fin_clerk', v_id);
  insert into public.positions (name, position_group, tier, requires_committee)
    values ('Committee Member', 'senate_internal', 'senator', true) returning id into v_id;
  perform tests.put('position:committee_member', v_id);

  perform tests.add_member('fin_viewer');
  perform tests.assign('fin_viewer', 'fin_advisor');
  perform tests.add_member('fin_executive');
  perform tests.assign('fin_executive', 'fin_clerk');
  perform tests.add_member('fin_senator');
  perform tests.assign('fin_senator', 'committee_member', 'fin');
  perform tests.add_member('fin_lead');
  perform tests.assign('fin_lead', 'chair', 'fin');
  perform tests.add_member('fin_ended');
  perform tests.assign('fin_ended', 'caucus');
  insert into public.member_positions (member_id, position_id, committee_id, assigned_at, ended_at)
    values (tests.id('member:fin_ended'), tests.id('position:chair'), tests.id('committee:fin'),
            now() - interval '30 days', now() - interval '1 day');
  perform tests.add_member('fin_roster');
  perform tests.assign('fin_roster', 'caucus');
  insert into public.committee_memberships (committee_id, member_id)
    values (tests.id('committee:fin'), tests.id('member:fin_roster'));

  insert into public.finance_statuses (label, kind, sort_order, is_default)
    values ('Requested', 'requested', 1, true) returning id into v_id;
  perform tests.put('fs:requested', v_id);
  insert into public.finance_statuses (label, kind, sort_order) values ('Under review', 'in_review', 2)
    returning id into v_id;
  perform tests.put('fs:review', v_id);
  insert into public.finance_statuses (label, kind, sort_order) values ('Approved', 'approved', 3)
    returning id into v_id;
  perform tests.put('fs:approved', v_id);
  insert into public.finance_statuses (label, kind, sort_order) values ('Paid', 'paid', 4) returning id into v_id;
  perform tests.put('fs:paid', v_id);
  insert into public.finance_statuses (label, kind, sort_order) values ('Denied', 'denied', 5) returning id into v_id;
  perform tests.put('fs:denied', v_id);

  insert into public.finance_requests (title, description, requested_amount_cents, status_id, sga_contact_member_id,
                                       rso_name, rso_email, due_date, created_by)
    values ('Chess Club tournament fees', 'Entry fees for the spring tournament', 25000, tests.id('fs:requested'),
            tests.id('member:fin_lead'), 'Chess Club', 'chess@jhu.test', current_date + 14, tests.id('member:fin_lead'))
    returning id into v_id;
  perform tests.put('fin_1', v_id);
  insert into public.finance_requests (title, description, requested_amount_cents, approved_amount_cents, status_id,
                                       outcome_note, created_by)
    values ('Debate travel', 'Bus to the regional', 80000, 60000, tests.id('fs:paid'), 'Paid by check 1042',
            tests.id('member:fin_lead'))
    returning id into v_id;
  perform tests.put('fin_closed', v_id);

  insert into public.finance_actions (finance_request_id, member_id, note, created_by)
    values (tests.id('fin_1'), tests.id('member:fin_lead'), 'Received the request', tests.id('member:fin_lead'))
    returning id into v_id;
  perform tests.put('act_1', v_id);

  -- An invoice attached only to fin_1, and a document attached to fin_1 and to ini_aa.
  insert into public.documents (title, kind, url, uploaded_by)
    values ('Chess Club invoice', 'link', 'https://example.edu/invoice', tests.id('member:fin_lead'))
    returning id into v_id;
  perform tests.put('doc_invoice', v_id);
  insert into public.record_links (a_type, a_id, b_type, b_id, created_by)
    values ('finance_request', tests.id('fin_1'), 'document', tests.id('doc_invoice'), tests.id('member:fin_lead'))
    returning id into v_id;
  perform tests.put('link_invoice', v_id);
  insert into public.documents (title, kind, url, uploaded_by)
    values ('Tournament flyer', 'link', 'https://example.edu/flyer', tests.id('member:fin_lead'))
    returning id into v_id;
  perform tests.put('doc_both', v_id);
  insert into public.record_links (a_type, a_id, b_type, b_id, created_by)
    values ('finance_request', tests.id('fin_1'), 'document', tests.id('doc_both'), tests.id('member:fin_lead'));
  insert into public.record_links (a_type, a_id, b_type, b_id, created_by)
    values ('initiative', tests.id('ini_aa'), 'document', tests.id('doc_both'), tests.id('member:fin_lead'));
  insert into public.record_links (a_type, a_id, b_type, b_id, created_by)
    values ('finance_request', tests.id('fin_1'), 'initiative', tests.id('ini_aa'), tests.id('member:fin_lead'))
    returning id into v_id;
  perform tests.put('link_fin_ini', v_id);
end
$fixture$;

-- Part 1: every operation, every actor ---------------------------------------------------------

create table tests.finance_matrix (
  ord serial primary key,
  area text not null,
  label text not null,
  op text not null,
  -- viewer, executive, senator, committee_lead, leadership,
  -- fin_viewer, fin_executive, fin_senator, fin_lead, fin_ended, fin_roster
  expect boolean[] not null check (cardinality(expect) = 11),
  control boolean not null default true
);

create function tests.finance_actors()
returns text[]
language sql immutable
as $$
  select array['viewer', 'executive', 'senator', 'committee_lead', 'leadership',
               'fin_viewer', 'fin_executive', 'fin_senator', 'fin_lead', 'fin_ended', 'fin_roster']
$$;

insert into tests.finance_matrix (area, label, op, expect, control) values
('Access', 'hold finance_access',
  $$select 1 where private.has_capability('finance_access')$$, '{f,f,f,f,t,t,t,t,t,f,f}', false),
('Access', 'see finance_access in my_access()',
  $$select 1 where (public.my_access() -> 'capabilities') ? 'finance_access'$$, '{f,f,f,f,t,t,t,t,t,f,f}', false),

('finance_requests', 'read a request',
  $$select 1 from public.finance_requests where id = tests.id('fin_1')$$, '{f,f,f,f,t,t,t,t,t,f,f}', true),
('finance_requests', 'read a closed request',
  $$select 1 from public.finance_requests where id = tests.id('fin_closed')$$, '{f,f,f,f,t,t,t,t,t,f,f}', true),
('finance_requests', 'create a request',
  $$insert into public.finance_requests (title, description, requested_amount_cents, status_id, rso_name)
    values ('Film Society screening', 'Projector rental', 12000, tests.id('fs:requested'), 'Film Society')$$,
  '{f,f,f,f,t,t,t,t,t,f,f}', true),
('finance_requests', 'edit a request''s fields',
  $$update public.finance_requests set approved_amount_cents = 20000, po_invoice_number = 'PO-1188'
    where id = tests.id('fin_1')$$, '{f,f,f,f,t,t,t,t,t,f,f}', true),
('finance_requests', 'change a request''s status',
  $$update public.finance_requests set status_id = tests.id('fs:approved') where id = tests.id('fin_1')$$,
  '{f,f,f,f,t,t,t,t,t,f,f}', true),
('finance_requests', 'archive a request',
  $$update public.finance_requests set is_archived = true where id = tests.id('fin_1')$$,
  '{f,f,f,f,t,t,t,t,t,f,f}', true),
('finance_requests', 'delete a request (nobody: archive instead)',
  $$delete from public.finance_requests where id = tests.id('fin_closed')$$, '{f,f,f,f,f,f,f,f,f,f,f}', true),

('finance_actions', 'read the actions log',
  $$select 1 from public.finance_actions where id = tests.id('act_1')$$, '{f,f,f,f,t,t,t,t,t,f,f}', true),
('finance_actions', 'log an action',
  $$insert into public.finance_actions (finance_request_id, note) values (tests.id('fin_1'), 'Emailed the RSO')$$,
  '{f,f,f,f,t,t,t,t,t,f,f}', true),
('finance_actions', 'log an action that changes the status',
  $$insert into public.finance_actions (finance_request_id, note, status_id)
    values (tests.id('fin_1'), 'Sent to the committee', tests.id('fs:review'))$$, '{f,f,f,f,t,t,t,t,t,f,f}', true),
('finance_actions', 'correct an action',
  $$update public.finance_actions set note = 'Received the request by email' where id = tests.id('act_1')$$,
  '{f,f,f,f,t,t,t,t,t,f,f}', true),
('finance_actions', 'delete an action (nobody)',
  $$delete from public.finance_actions where id = tests.id('act_1')$$, '{f,f,f,f,f,f,f,f,f,f,f}', true),

('finance_statuses', 'read the status list',
  $$select 1 from public.finance_statuses where id = tests.id('fs:requested')$$, '{f,f,f,f,t,t,t,t,t,f,f}', true),
('finance_statuses', 'add a status (Settings)',
  $$insert into public.finance_statuses (label, kind) values ('On hold', 'in_review')$$,
  '{f,f,f,f,t,f,f,f,f,f,f}', true),
('finance_statuses', 'rename a status (Settings)',
  $$update public.finance_statuses set label = 'Submitted' where id = tests.id('fs:requested')$$,
  '{f,f,f,f,t,f,f,f,f,f,f}', true),
('finance_statuses', 'delete an unused status (Settings)',
  $$delete from public.finance_statuses where id = tests.id('fs:denied')$$, '{f,f,f,f,t,f,f,f,f,f,f}', true),

('audit_log', 'read a request''s changelog',
  $$select 1 from public.audit_log where entity_type = 'finance_request' and entity_id = tests.id('fin_1')$$,
  '{f,f,f,f,t,t,t,t,t,f,f}', true),

('record_links', 'read the invoice''s link',
  $$select 1 from public.record_links where id = tests.id('link_invoice')$$, '{f,f,f,f,t,t,t,t,t,f,f}', true),
('record_links', 'see the request from the initiative it is linked to',
  $$select 1 from public.record_links_both where record_type = 'initiative' and record_id = tests.id('ini_aa')
    and linked_type = 'finance_request'$$, '{f,f,f,f,t,t,t,t,t,f,f}', true),
('record_links', 'attach a readable document (needs log_records too)',
  $$insert into public.record_links (a_type, a_id, b_type, b_id)
    values ('finance_request', tests.id('fin_1'), 'document', tests.id('doc_other'))$$,
  '{f,f,f,f,t,f,t,t,t,f,f}', true),
('record_links', 'link a request to a decision',
  $$insert into public.record_links (a_type, a_id, b_type, b_id)
    values ('decision', tests.id('dec_other'), 'finance_request', tests.id('fin_1'))$$,
  '{f,f,f,f,t,f,t,t,t,f,f}', true),
('record_links', 'detach a document someone else attached',
  $$delete from public.record_links where id = tests.id('link_invoice')$$, '{f,f,f,f,t,f,t,t,t,f,f}', true),
('record_links', 'remove a request''s link to an initiative',
  $$delete from public.record_links where id = tests.id('link_fin_ini')$$, '{f,f,f,f,t,f,t,t,t,f,f}', true),

('documents', 'read an invoice attached only to a request',
  $$select 1 from public.documents where id = tests.id('doc_invoice')$$, '{f,f,f,f,t,t,t,t,t,f,f}', true),
('documents', 'read its file (storage rule)',
  $$select 1 where private.can_read_document(tests.id('doc_invoice'))$$, '{f,f,f,f,t,t,t,t,t,f,f}', false),
('documents', 'read a document also attached to an initiative',
  $$select 1 from public.documents where id = tests.id('doc_both')$$, '{t,t,t,t,t,t,t,t,t,t,t}', true);

select plan(
  (select (count(*) * 11 + count(*) filter (where control))::int from tests.finance_matrix)
  + 50
);

select is(
  tests.can_as(s.actor, s.op), s.expected,
  format('%s: %s | %s %s', s.area, s.label, s.actor, case when s.expected then 'can' else 'cannot' end))
from (
  select m.ord, t.n, t.actor, m.area, m.label, m.op, m.expect[t.n] as expected
  from tests.finance_matrix m
  cross join unnest(tests.finance_actors()) with ordinality t (actor, n)
  order by m.ord, t.n
  offset 0
) s;

select ok(
  (select bool_and(tests.owner_can(t.actor, m.op)) from unnest(tests.finance_actors()) t (actor)),
  format('control: "%s" succeeds for every actor with RLS bypassed', m.label))
from (select * from tests.finance_matrix where control order by ord offset 0) m;

-- A non-Finance Senator and a Viewer read nothing and write nothing, by any route ------------

select is(tests.count_as(r.actor, $$select (select count(*) from public.finance_requests)
    + (select count(*) from public.finance_actions)
    + (select count(*) from public.finance_statuses)
    + (select count(*) from public.audit_log where entity_type = 'finance_request')
    + (select count(*) from public.record_links where a_type = 'finance_request' or b_type = 'finance_request')
    + (select count(*) from public.record_links_both where linked_type = 'finance_request')
    + (select count(*) from public.documents where id = tests.id('doc_invoice'))$$), 0::bigint,
  format('%s reads no finance request, action, status, changelog row, link or invoice', r.actor))
from unnest(array['viewer', 'senator']) r (actor);

-- Part 2: the rules ------------------------------------------------------------------------------

-- Refs (the existing ref-sequence pattern)
select matches((select ref from public.finance_requests where id = tests.id('fin_1')), '^FIN-\d{4,}$',
  'requests get a FIN- ref');
select throws_ok($$select tests.run_as('fin_lead', $q$update public.finance_requests set ref = 'FIN-9999'
  where id = tests.id('fin_1')$q$)$$, '42501', null, 'clients cannot write a ref (no grant)');
select throws_ok($$update public.finance_requests set ref = 'FIN-9999' where id = tests.id('fin_1')$$, 'SG007', null,
  'and a ref never changes, even for the table owner');
select is((select status_changed_at from public.finance_requests where id = tests.id('fin_1')),
  (select created_at from public.finance_requests where id = tests.id('fin_1')),
  'a new request''s status clock starts when it is created');

-- The outcome-note guard (SG010), by every route
select throws_ok($$select tests.run_as('fin_lead', $q$update public.finance_requests set status_id = tests.id('fs:paid')
  where id = tests.id('fin_1')$q$)$$, 'SG010', null, 'closing a request without an outcome note is refused');
select throws_ok($$select tests.run_as('fin_lead', $q$update public.finance_requests set status_id = tests.id('fs:denied'),
  outcome_note = '   ' where id = tests.id('fin_1')$q$)$$, 'SG010', null, 'a blank outcome note does not count');
select throws_ok($$select tests.run_as('fin_lead', $q$insert into public.finance_requests
  (title, description, requested_amount_cents, status_id) values ('Late', 'Already paid', 100, tests.id('fs:paid'))$q$)$$,
  'SG010', null, 'creating a request in a closed status needs an outcome note too');
select throws_ok($$select tests.run_as('fin_lead', $q$update public.finance_requests set outcome_note = null
  where id = tests.id('fin_closed')$q$)$$, 'SG010', null, 'a closed request cannot lose its outcome note');
select lives_ok($$select tests.run_as('fin_lead', $q$update public.finance_requests set status_id = tests.id('fs:denied'),
  outcome_note = 'Outside the funding guidelines' where id = tests.id('fin_1')$q$)$$,
  'closing with an outcome note works');
select ok((select closed_at = now() and status_changed_at = now() from public.finance_requests
  where id = tests.id('fin_1')), 'closing sets closed_at and restarts the status clock');
select lives_ok($$select tests.run_as('fin_lead', $q$update public.finance_requests set status_id = tests.id('fs:review'),
  outcome_note = null where id = tests.id('fin_1')$q$)$$, 'reopening needs nothing, and may clear the note');
select ok((select closed_at is null from public.finance_requests where id = tests.id('fin_1')),
  'and clears closed_at');

-- The actions log moves the status in the same statement, under the caller's rights
select tests.run_as('fin_senator', $$insert into public.finance_actions (finance_request_id, note, status_id)
  values (tests.id('fin_1'), 'Committee approved $200', tests.id('fs:approved'))$$);
select is((select status_id from public.finance_requests where id = tests.id('fin_1')), tests.id('fs:approved'),
  'logging an action with a status moves the request to it');
select is((select member_id from public.finance_actions where note = 'Committee approved $200'),
  tests.id('member:fin_senator'), 'the action records who took it (the logger by default)');
select is((select created_by from public.finance_actions where note = 'Committee approved $200'),
  tests.id('member:fin_senator'), 'and who logged it');
select is((select occurred_on from public.finance_actions where note = 'Committee approved $200'),
  private.app_today(), 'dated today in SGA''s time zone by default');
select tests.run_as('fin_senator', $$insert into public.finance_actions (finance_request_id, note, status_id)
  values (tests.id('fin_1'), 'Still approved', tests.id('fs:approved'))$$);
select is((select status_id from public.finance_actions where note = 'Still approved'), null::uuid,
  'an action naming the current status records no status change');
select tests.run_as('fin_lead', $$insert into public.finance_actions (finance_request_id, note, status_id)
  values (tests.id('fin_1'), 'Paid by check 1077', tests.id('fs:paid'))$$);
select ok((select status_id = tests.id('fs:paid') and outcome_note = 'Paid by check 1077' and closed_at is not null
  from public.finance_requests where id = tests.id('fin_1')),
  'closing through an action uses its note as the outcome note');
select throws_ok($$select tests.run_as('senator', $q$insert into public.finance_actions (finance_request_id, note, status_id)
  values (tests.id('fin_closed'), 'Reopen', tests.id('fs:review'))$q$)$$, '42501', null,
  'a member without finance_access cannot move a status through the log');
select is((select status_id from public.finance_requests where id = tests.id('fin_closed')), tests.id('fs:paid'),
  '...and the request is unchanged');

-- The status list (the Settings list pattern)
select throws_ok($$select tests.run_as('leadership', $q$update public.finance_statuses set kind = 'in_review'
  where id = tests.id('fs:paid')$q$)$$, 'SG003', null,
  'a status in use cannot move between closed and open kinds');
select lives_ok($$select tests.run_as('leadership', $q$update public.finance_statuses set kind = 'withdrawn'
  where id = tests.id('fs:paid')$q$)$$, 'but it can move to another closed kind');
select throws_ok($$select tests.run_as('leadership', $q$delete from public.finance_statuses
  where id = tests.id('fs:approved')$q$)$$, '23503', null,
  'a status in use cannot be deleted, even when only the actions log uses it');
select throws_ok($$select tests.run_as('leadership', $q$insert into public.finance_statuses (label, kind, is_default)
  values ('Settled', 'paid', true)$q$)$$, '23514', null, 'the default status is never a closed kind');
select throws_ok($$select tests.run_as('leadership', $q$insert into public.finance_statuses (label, kind, is_default)
  values ('New', 'requested', true)$q$)$$, '23505', null, 'there is one default status at most');
select throws_ok($$select tests.run_as('leadership', $q$insert into public.finance_statuses (label, kind)
  values ('paid', 'paid')$q$)$$, '23505', null, 'labels are unique ignoring case');
select throws_ok($$select tests.run_as('fin_lead', $q$insert into public.finance_requests
  (title, description, requested_amount_cents, status_id) values ('Refund', 'Negative', -100, tests.id('fs:requested'))$q$)$$,
  '23514', null, 'amounts are never negative');

-- The changelog: every change, in plain language
select tests.run_as('fin_lead', $$update public.finance_requests set requested_amount_cents = 123456,
  sga_contact_member_id = tests.id('member:fin_senator'), title = 'Debate regional travel'
  where id = tests.id('fin_closed')$$);
select is((select old_display || ' -> ' || new_display from public.audit_log
  where entity_id = tests.id('fin_closed') and field = 'requested_amount_cents'), '$800.00 -> $1,234.56',
  'amount changes read in dollars');
select is((select new_display from public.audit_log where entity_id = tests.id('fin_closed')
  and field = 'sga_contact_member_id'), 'Fin Senator', 'the SGA point of contact reads as a name');
select is((select actor_id from public.audit_log where entity_id = tests.id('fin_closed') and field = 'title'),
  tests.id('member:fin_lead'), 'each change records who made it');
select is((select new_display from public.audit_log where entity_id = tests.id('fin_1') and field = 'status_id'
  order by id desc limit 1), 'Paid', 'status changes read as the status label');
select is((select count(*) from public.audit_log where entity_type = 'finance_request' and entity_id = tests.id('fin_1')
  and table_name = 'finance_actions' and action = 'insert'), 4::bigint, 'each logged action is in the changelog');
select is((select new_display from public.audit_log where entity_id = tests.id('fin_1') and table_name = 'record_links'
  and action = 'insert' and new_value ->> 'linked_id' = tests.id('doc_invoice')::text), 'Chess Club invoice',
  'attaching a document is in the changelog, by title');
select tests.run_as('fin_lead', $$delete from public.record_links where id = tests.id('link_invoice')$$);
select is((select old_display from public.audit_log where entity_id = tests.id('fin_1') and table_name = 'record_links'
  and action = 'delete'), 'Chess Club invoice', 'and so is detaching it');

-- Review fixes: reopening clears the outcome, the contact picker, and the atomic action write
insert into public.finance_requests (title, description, requested_amount_cents, status_id, created_by)
  values ('Reopen test', 'Outcome lifecycle', 1000, tests.id('fs:requested'), tests.id('member:fin_lead'));
select tests.put('fin_t', (select id from public.finance_requests where title = 'Reopen test'));

select tests.run_as('fin_lead', $$select public.record_finance_action(tests.id('fin_t'), 'Paid by check 2001',
  null, tests.id('fs:paid'))$$);
select is((select outcome_note from public.finance_requests where id = tests.id('fin_t')), 'Paid by check 2001',
  'closing through the action function uses its note as the outcome');
select tests.run_as('fin_lead', $$select public.record_finance_action(tests.id('fin_t'), 'Check bounced, reopening',
  null, tests.id('fs:review'))$$);
select is((select outcome_note from public.finance_requests where id = tests.id('fin_t')), null::text,
  'reopening clears the old outcome note');
select throws_ok($$select tests.run_as('fin_lead', $q$update public.finance_requests set status_id = tests.id('fs:denied')
  where id = tests.id('fin_t')$q$)$$, 'SG010', null, 'so closing again needs a new outcome note');
select tests.run_as('fin_lead', $$select public.record_finance_action(tests.id('fin_t'), 'Reissued check 2002',
  null, tests.id('fs:paid'))$$);
select is((select outcome_note from public.finance_requests where id = tests.id('fin_t')), 'Reissued check 2002',
  'and the new closing action''s note becomes the outcome');
select tests.run_as('fin_lead', $$select public.record_finance_action(tests.id('fin_t'), 'Reopened for a refund',
  null, tests.id('fs:review'), 'Refund pending', 5000)$$);
select ok((select outcome_note = 'Refund pending' and approved_amount_cents = 5000 and closed_at is null
  from public.finance_requests where id = tests.id('fin_t')),
  'a note written with the reopening is kept, with the approved amount');

-- A failing action (a blank note) leaves the request unchanged: no outcome, amount or status
select throws_ok($$select tests.run_as('fin_lead', $q$select public.record_finance_action(tests.id('fin_t'), '   ',
  null, tests.id('fs:paid'), 'Should not stick', 99999)$q$)$$, '23514', null,
  'an action that fails to save raises');
select ok((select outcome_note = 'Refund pending' and approved_amount_cents = 5000 and status_id = tests.id('fs:review')
  from public.finance_requests where id = tests.id('fin_t')), 'and the request keeps its outcome, amount and status');
select throws_ok($$select tests.run_as('senator', $q$select public.record_finance_action(tests.id('fin_t'), 'Nope')$q$)$$,
  '42501', null, 'a member without finance access cannot use the action function');

-- Who can be the SGA contact: members with finance access only
select ok(tests.count_as('fin_lead', $$select count(*) from public.finance_contact_member_ids() i
  where i = tests.id('member:fin_senator')$$) = 1, 'the picker offers a member with a Finance position');
select is(tests.count_as('fin_lead', $$select count(*) from public.finance_contact_member_ids() i
  where i in (tests.id('member:senator'), tests.id('member:fin_roster'), tests.id('member:fin_ended'))$$), 0::bigint,
  'but not members without finance access');
select is(tests.count_as('senator', $$select count(*) from public.finance_contact_member_ids()$$), 0::bigint,
  'and nothing to a member without finance access');

-- Access follows positions on the next statement, with no deploy
update public.member_positions set ended_at = now() where id = tests.id('assignment:fin_lead');
select ok(not tests.can_as('fin_lead', $$select 1 from public.finance_requests$$),
  'ending the Finance chair''s position removes their access at once');
select ok(tests.can_as('fin_lead', $$select 1 from public.documents where id = tests.id('doc_invoice')$$),
  'they still read a document they uploaded (the uploader rule for every document)');
update public.member_positions set ended_at = null where id = tests.id('assignment:fin_lead');

-- Notebook privacy is untouched: Finance access reaches no one else's notes
select is(tests.count_as('fin_lead', $$select count(*) from public.notebook_entries$$), 0::bigint,
  'a Finance chair reads no one else''s notebook entries');

select * from finish();
rollback;
