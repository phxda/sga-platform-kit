-- Task 11.4: finance requests in the rest of the platform. Search, the Settings list helpers,
-- the stall-days setting and the reminder job, each as someone with finance access and as
-- people without it. Nothing finance reaches a member who lacks finance_access: not in
-- search, not in reminders or escalations, not in the Settings helpers.
begin;
\ir fixtures/rls.psql

do $fixture$
declare
  v_id uuid;
begin
  insert into public.committees (name, slug, kind) values ('Finance', 'finance', 'standing') returning id into v_id;
  perform tests.put('committee:fin', v_id);
  perform tests.add_member('fin_lead');
  perform tests.assign('fin_lead', 'chair', 'fin');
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
  insert into public.finance_statuses (label, kind, sort_order) values ('Paid', 'paid', 3) returning id into v_id;
  perform tests.put('fs:paid', v_id);
  insert into public.finance_statuses (label, kind, sort_order, is_archived) values ('Old status', 'requested', 4, true)
    returning id into v_id;
  perform tests.put('fs:old', v_id);

  -- fin_over: past due, contact is the Finance chair. fin_senator: past due, but its contact
  -- is a Senator with no finance access. fin_stall: not due, stuck since October.
  insert into public.finance_requests (title, description, requested_amount_cents, status_id, sga_contact_member_id,
                                       rso_name, due_date)
    values ('Quokka Society banquet', 'Catering deposit', 45000, tests.id('fs:requested'), tests.id('member:fin_lead'),
            'Quokka Society', '2026-11-10') returning id into v_id;
  perform tests.put('fin_over', v_id);
  insert into public.finance_requests (title, description, requested_amount_cents, status_id, sga_contact_member_id,
                                       rso_name, due_date)
    values ('Zebra Club supplies', 'Paint and canvases', 12000, tests.id('fs:requested'), tests.id('member:senator'),
            'Zebra Club', '2026-11-10') returning id into v_id;
  perform tests.put('fin_senator', v_id);
  insert into public.finance_requests (title, description, requested_amount_cents, status_id, sga_contact_member_id,
                                       rso_name)
    values ('Narwhal Union flyers', 'Printing', 3000, tests.id('fs:review'), tests.id('member:fin_lead'),
            'Narwhal Union') returning id into v_id;
  perform tests.put('fin_stall', v_id);
  update public.finance_requests set status_changed_at = '2026-10-01 16:00:00+00' where id = v_id;
  insert into public.finance_requests (title, description, requested_amount_cents, status_id, outcome_note,
                                       sga_contact_member_id, rso_name, due_date)
    values ('Closed Gecko trip', 'Paid already', 9000, tests.id('fs:paid'), 'Paid', tests.id('member:fin_lead'),
            'Gecko Club', '2026-10-01') returning id into v_id;
  perform tests.put('fin_closed', v_id);
  insert into public.finance_requests (title, description, requested_amount_cents, status_id, sga_contact_member_id,
                                       rso_name, due_date, is_archived)
    values ('Archived Heron request', 'Old', 100, tests.id('fs:requested'), tests.id('member:fin_lead'),
            'Heron Club', '2026-10-02', true) returning id into v_id;
  perform tests.put('fin_archived', v_id);
  insert into public.finance_actions (finance_request_id, note, status_id)
    values (tests.id('fin_over'), 'Logged', null);
end
$fixture$;

-- Escalations go to President holders and to Caucus holders; only the former has finance access.
insert into public.escalation_recipient_positions (position_id)
  values (tests.id('position:president')), (tests.id('position:caucus'));

create function pg_temp.at(p_ts text) returns jsonb language sql as
  $$ select public.run_reminders(p_ts::timestamptz) $$;
create function pg_temp.fin_notes(p_event text, p_subject text, p_recipient text) returns bigint
  language sql as $$
  select count(*) from public.notifications
  where event = p_event::public.notification_event and subject_id = tests.id(p_subject)
    and recipient_id = tests.id('member:' || p_recipient)
$$;

select plan(38);

-- Search ------------------------------------------------------------------------------------
select is(tests.count_as('leadership', $$select count(*) from public.search_finance('Quokka')$$), 1::bigint,
  'Leadership finds a request by title');
select is(tests.count_as('fin_lead', $$select count(*) from public.search_finance('quokka society')$$), 1::bigint,
  'a Finance chair finds it by RSO name');
select is(tests.count_as('fin_lead', format($$select count(*) from public.search_finance(%L) where is_exact$$,
    (select lower(ref) from public.finance_requests where id = tests.id('fin_over'))))
  + tests.count_as('fin_lead', format($$select count(*) from public.search_finance(%L) where is_exact$$,
    (select replace(ref, '-', ' ') from public.finance_requests where id = tests.id('fin_over')))), 2::bigint,
  'an exact FIN ID (any spelling) jumps to the record');
select ok(tests.count_as('fin_lead', $$select count(*) from public.search_finance('Narwhal')$$) = 1
  and (tests.count_as('fin_lead', $$select count(*) from public.search_finance('Heron')$$) = 0), 'archived requests are left out of text matches');
select is(tests.count_as('fin_lead', format($$select count(*) from public.search_finance(%L)$$,
  (select ref from public.finance_requests where id = tests.id('fin_archived')))), 1::bigint,
  'but an archived request still opens by its exact ID');
select is(tests.count_as('fin_lead', $$select count(*) from public.search_finance('Quokka') where url like '/finance/FIN-%' and record_type = 'finance_request'$$), 1::bigint,
  'a result links to the request page');
select is(tests.count_as('senator', $$select count(*) from public.search_finance('Quokka')$$), 0::bigint, 'a Senator finds nothing');
select is(tests.count_as('viewer', $$select count(*) from public.search_finance('Quokka')$$), 0::bigint, 'a Viewer finds nothing');
select is(tests.count_as('executive', $$select count(*) from public.search_finance('Quokka')$$), 0::bigint,
  'an Executive (the Treasurer) finds nothing');
select is(tests.count_as('committee_lead', $$select count(*) from public.search_finance('Quokka')$$), 0::bigint,
  'a Committee Chair outside Finance finds nothing');
select is(tests.count_as('fin_roster', $$select count(*) from public.search_finance('Quokka')$$), 0::bigint,
  'a Finance roster member without a position finds nothing');
select is(tests.count_as('senator', format($$select count(*) from public.search_finance(%L)$$,
  (select ref from public.finance_requests where id = tests.id('fin_over')))), 0::bigint,
  'and not by exact ID either');
select is(tests.count_as('leadership', $$select count(*) from public.search('Quokka') where record_type = 'finance_request'$$)
  + tests.count_as('leadership', format($$select count(*) from public.search(%L)$$,
    (select ref from public.finance_requests where id = tests.id('fin_over')))), 0::bigint,
  'the general search function never returns finance rows');

-- Settings list helpers ---------------------------------------------------------------------
select ok(tests.owner_can('leadership', $$select 1 from public.config_list_usage('finance_statuses')$$),
  'Leadership reads finance status usage');
select is(tests.count_as('leadership', format($$select uses from public.config_list_usage('finance_statuses') where id = %L$$,
  tests.id('fs:requested'))), 3::bigint, 'usage counts requests in Requested (3 of them, one archived)');
select is(tests.count_as('leadership', format($$select uses from public.config_list_usage('finance_statuses') where id = %L$$,
  tests.id('fs:paid'))), 1::bigint, 'and in Paid');
select throws_ok($$select tests.run_as('fin_lead', 'select * from public.config_list_usage(''finance_statuses'')')$$, '42501', null,
  'even a Finance chair cannot read Settings usage');
select throws_ok($$select tests.run_as('senator', 'select * from public.config_list_usage(''finance_statuses'')')$$, '42501', null,
  'nor can a Senator');
select throws_ok(
  format('select tests.run_as(%L, %L)', 'leadership',
    format('delete from public.finance_statuses where id = %L', tests.id('fs:requested'))),
  '23503', null, 'a status in use cannot be deleted');
select throws_ok(
  format('select tests.run_as(%L, %L)', 'leadership',
    format('select public.reassign_config_entry(''finance_statuses'', %L, %L)', tests.id('fs:requested'), tests.id('fs:old'))),
  '22023', null, 'requests cannot be moved to an archived status');
select is(tests.count_as('leadership', format($$select public.reassign_config_entry('finance_statuses', %L, %L)$$,
  tests.id('fs:review'), tests.id('fs:requested'))), 1::bigint, 'moving requests off Under review moves the one request');
select is((select status_id from public.finance_requests where id = tests.id('fin_stall')), tests.id('fs:requested'),
  'and it is now in the new status');
select tests.run_as('leadership', format($$select public.reorder_config_list('finance_statuses', array[%L, %L]::uuid[])$$,
  tests.id('fs:review'), tests.id('fs:requested')));
select ok(true, 'Leadership can reorder finance statuses');
select is((select sort_order from public.finance_statuses where id = tests.id('fs:review')), 0, 'and the order applies');
select tests.run_as('leadership', format($$select public.set_config_list_default('finance_statuses', %L)$$,
  tests.id('fs:review')));
select ok(true, 'Leadership can set the default finance status');
select is((select label from public.finance_statuses where is_default), 'Under review', 'and exactly that one is the default');
select ok(not tests.can_as('fin_lead', $$update public.settings set finance_stall_days = 3$$),
  'a Finance chair cannot change the stall days');
select ok(tests.can_as('leadership', $$update public.settings set finance_stall_days = 14$$), 'Leadership can');
select throws_ok($$update public.settings set finance_stall_days = 0$$, '23514', null, 'stall days must be at least 1');

-- Reminders ------------------------------------------------------------------------------
-- Moving the request between statuses (above) restarted its stall clock; set it back.
update public.finance_requests set status_changed_at = '2026-10-01 16:00:00+00' where id = tests.id('fin_stall');
-- Nov 10: not yet overdue (the day after the due date); the stalled one is already reminded.
select pg_temp.at('2026-11-10T17:00:00Z');
select is((select count(*) from public.notifications where event = 'finance_request_overdue'), 0::bigint,
  'no overdue reminder is sent on the due date');
-- Nov 11: overdue. The Finance chair is reminded once; the Senator contact is not.
select pg_temp.at('2026-11-11T17:00:00Z');
select is(pg_temp.fin_notes('finance_request_overdue', 'fin_over', 'fin_lead'), 1::bigint,
  'the SGA contact is reminded the day after the due date');
select is(pg_temp.fin_notes('finance_request_overdue', 'fin_senator', 'senator'), 0::bigint,
  'a contact without finance access is not reminded');
select is(pg_temp.fin_notes('finance_request_stalled', 'fin_stall', 'fin_lead'), 1::bigint,
  'a request stuck in a status for 14 days is reminded as stalled');
select is((select count(*) from public.notifications where subject_type = 'finance_request'
  and recipient_id in (tests.id('member:senator'), tests.id('member:viewer'), tests.id('member:executive'),
                       tests.id('member:committee_lead'), tests.id('member:fin_roster'))), 0::bigint,
  'no member without finance access has any finance notification');
select is((select count(*) from public.notifications where subject_id in (tests.id('fin_closed'), tests.id('fin_archived'))), 0::bigint,
  'closed and archived requests are never reminded');
create temp table before_rerun on commit drop as
  select (select count(*) from public.reminder_log) as logs, (select count(*) from public.notifications) as notes;
select pg_temp.at('2026-11-11T22:00:00Z');
select is((select count(*) from public.notifications), (select notes from before_rerun), 'running again the same day sends nothing new');
-- Nov 14: escalation (overdue_since Nov 11 + delay 3). Only a holder with finance access hears.
select pg_temp.at('2026-11-14T17:00:00Z');
select is(pg_temp.fin_notes('escalated', 'fin_over', 'leadership'), 1::bigint,
  'an escalation reaches an escalation-position holder who has finance access');
select is((select count(*) from public.notifications where event = 'escalated' and subject_type = 'finance_request'
  and recipient_id in (tests.id('member:senator'), tests.id('member:other'))), 0::bigint,
  'and never a holder who does not');

select * from finish();
rollback;
