-- Task 12.2: finding likely duplicates and accepting a minutes suggestion.
--
-- public.similar_open_records warns about open initiatives and open tasks with a close
-- title, under the caller's row security. public.accept_minutes_suggestion creates the task
-- or the initiative and decides the suggestion in one transaction, with the same rights as
-- the screens it replaces: a failure leaves the suggestion pending and nothing created.
begin;
\ir fixtures/rls.psql
select plan(32);

-- Extra actors: aa_roster (Senator tier, on the Academic Affairs roster), aa_viewer (Viewer
-- tier, on its roster).
do $fixture$
begin
  perform tests.add_member('aa_roster');
  perform tests.assign('aa_roster', 'caucus');
  insert into public.committee_memberships (committee_id, member_id)
    values (tests.id('committee:aa'), tests.id('member:aa_roster'));
  perform tests.add_member('aa_viewer');
  perform tests.assign('aa_viewer', 'advisor');
  insert into public.committee_memberships (committee_id, member_id)
    values (tests.id('committee:aa'), tests.id('member:aa_viewer'));
end
$fixture$;

-- Duplicate warnings ---------------------------------------------------------------------

insert into public.tasks (title, owner_id, due_date, created_by)
  values ('Email the Registrar about reading period', tests.id('member:senator'), current_date + 7, tests.id('member:senator'));
insert into public.tasks (title, owner_id, due_date, created_by)
  values ('Email the Registrar about final exams', tests.id('member:other'), current_date + 7, tests.id('member:other'));
insert into public.tasks (title, status, owner_id, due_date, created_by)
  values ('Order pizza for the retreat', 'done', tests.id('member:senator'), current_date + 7, tests.id('member:senator'));
select tests.act_as('senator');
select id, ref from public.create_initiative(jsonb_build_object(
  'title', 'Publish course evaluations', 'description', 'Make them public',
  'category_id', tests.id('category:other'), 'status_id', tests.id('status:proposed'),
  'target_date', (current_date + 90)::text,
  'lead', jsonb_build_object('kind', 'member', 'id', tests.id('member:senator'))));
select tests.act_as_owner();

select is(tests.count_as('senator', $q$select count(*) from public.similar_open_records(array['Publish course evaluations online']) where record_type = 'initiative'$q$),
  1::bigint, 'an open initiative with a close title is found');
select is(tests.count_as('senator', $q$select count(*) from public.similar_open_records(array['Email the Registrar about the reading period']) where record_type = 'task'$q$),
  1::bigint, 'a task the caller can read is found; another member''s standalone task is not');
select is(tests.count_as('leadership', $q$select count(*) from public.similar_open_records(array['Email the Registrar about the reading period']) where record_type = 'task'$q$),
  2::bigint, 'Leadership reads both tasks, so both are found');
select is(tests.count_as('senator', $q$select count(*) from public.similar_open_records(array['Order pizza for the retreat'])$q$),
  0::bigint, 'a finished task is not an open duplicate');
select is(tests.count_as('senator', $q$select count(*) from public.similar_open_records(array['Zebra crossing paint schedule'])$q$),
  0::bigint, 'unrelated titles match nothing');
select is(tests.count_as('senator', $q$select count(distinct idx) from public.similar_open_records(array['Zebra crossing paint schedule', 'Publish course evaluations', 'Publish course evaluations'])$q$),
  2::bigint, 'each title is matched on its own (idx names the title)');
select is(tests.count_as('senator', $q$select count(*) from public.similar_open_records(array['ab'])$q$),
  0::bigint, 'a very short title is not matched');
select throws_ok($$select tests.run_as('senator', $q$select * from public.similar_open_records(null)$q$)$$,
  '22023', null, 'a missing list is refused');
select throws_ok($$select tests.run_as('anon', $q$select * from public.similar_open_records(array['x'])$q$)$$,
  '42501', null, 'anonymous callers cannot call it');

-- Minutes to accept from -----------------------------------------------------------------

select lives_ok($$select tests.run_as('senator', $q$
  select public.create_minutes(
    tests.id('committee:aa'), date '2026-10-03', 'AA, October 3', 'claude-sonnet-5-5',
    'Jordan will email the Registrar. Launch a mentoring programme.', null,
    jsonb_build_array(
      jsonb_build_object('kind', 'task', 'title', 'Email the Registrar', 'description', 'Reading period',
        'source_excerpt', 'Jordan will email the Registrar.'),
      jsonb_build_object('kind', 'initiative', 'title', 'Launch a mentoring programme'),
      jsonb_build_object('kind', 'task', 'title', 'Book a room')))
$q$)$$, 'a Senator saves minutes with three suggestions');
select tests.put('min', id) from public.meeting_minutes where title = 'AA, October 3';
select tests.put('s_task', id) from public.minutes_suggestions where title = 'Email the Registrar';
select tests.put('s_ini', id) from public.minutes_suggestions where title = 'Launch a mentoring programme';
select tests.put('s_room', id) from public.minutes_suggestions where title = 'Book a room';

-- Who can accept ---------------------------------------------------------------------------

select throws_ok($$select tests.run_as('aa_viewer', $q$
  select * from public.accept_minutes_suggestion(tests.id('s_task'), '{}'::jsonb,
    jsonb_build_object('title', 'Email', 'owner_id', tests.id('member:senator'), 'due_date', '2026-10-20'))
$q$)$$, null, null, 'a Viewer-tier committee member cannot accept');
select throws_ok($$select tests.run_as('lead_ss', $q$
  select * from public.accept_minutes_suggestion(tests.id('s_task'), '{}'::jsonb,
    jsonb_build_object('title', 'Email', 'owner_id', tests.id('member:senator'), 'due_date', '2026-10-20'))
$q$)$$, 'P0002', null, 'nor a member of another committee who cannot read the minutes');
select is((select count(*) from public.tasks where title = 'Email'), 0::bigint, 'and nothing was created');
select is((select status::text from public.minutes_suggestions where id = tests.id('s_task')), 'pending',
  'the suggestion is still pending');

-- A failed accept leaves nothing -----------------------------------------------------------

select throws_ok($$select tests.run_as('senator', $q$
  select * from public.accept_minutes_suggestion(tests.id('s_task'), '{}'::jsonb,
    jsonb_build_object('title', 'Email the Registrar', 'due_date', '2026-10-20'))
$q$)$$, '23502', null, 'a task with no owner fails');
select is((select count(*) from public.tasks where title = 'Email the Registrar'), 0::bigint,
  'no task was created');
select is((select status::text from public.minutes_suggestions where id = tests.id('s_task')), 'pending',
  'the suggestion stays pending');
select throws_ok($$select tests.run_as('senator', $q$
  select * from public.accept_minutes_suggestion(tests.id('s_ini'), '{}'::jsonb,
    jsonb_build_object('title', 'Launch a mentoring programme', 'description', 'd',
      'category_id', tests.id('category:other'), 'status_id', tests.id('status:proposed'),
      'target_date', '2026-12-01'))
$q$)$$, '22023', null, 'an initiative with no lead fails');
select is((select count(*) from public.initiatives where title = 'Launch a mentoring programme'), 0::bigint,
  'no initiative was created');

-- Accepting a task ---------------------------------------------------------------------------

select tests.act_as('senator');
select kind, id, ref from public.accept_minutes_suggestion(tests.id('s_task'),
  jsonb_build_object('title', 'Email the Registrar by Friday', 'description', 'Reading period',
                     'owner_member_id', tests.id('member:other'), 'due_date', '2026-10-17'),
  jsonb_build_object('title', 'Email the Registrar by Friday', 'details', 'Reading period',
                     'owner_id', tests.id('member:other'), 'due_date', '2026-10-17'));
select tests.act_as_owner();

select is((select count(*) from public.tasks where title = 'Email the Registrar by Friday' and owner_id = tests.id('member:other')
  and due_date = date '2026-10-17'), 1::bigint, 'accepting creates the task with its owner and due date');
select is((select s.created_task_id from public.minutes_suggestions s where s.id = tests.id('s_task')),
  (select t.id from public.tasks t where t.title = 'Email the Registrar by Friday'),
  'the suggestion links to the task it created');
select is((select status::text || ':' || title from public.minutes_suggestions where id = tests.id('s_task')),
  'accepted:Email the Registrar by Friday', 'it is accepted, with the title the reviewer settled on');
select is((select decided_by from public.minutes_suggestions where id = tests.id('s_task')), tests.id('member:senator'),
  'stamped with who accepted it');
select is((select status::text from public.meeting_minutes where id = tests.id('min')), 'needs_review',
  'the minutes still await the other suggestions');
select throws_ok($$select tests.run_as('senator', $q$
  select * from public.accept_minutes_suggestion(tests.id('s_task'), '{}'::jsonb,
    jsonb_build_object('title', 'Again', 'owner_id', tests.id('member:senator'), 'due_date', '2026-10-20'))
$q$)$$, '22023', null, 'a decided suggestion cannot be accepted again');
select is((select count(*) from public.tasks where title = 'Again'), 0::bigint, 'and no second task appears');

-- Accepting an initiative ------------------------------------------------------------------

select tests.act_as('aa_roster');
select kind, id, ref from public.accept_minutes_suggestion(tests.id('s_ini'), '{}'::jsonb,
  jsonb_build_object('title', 'Launch a mentoring programme', 'description', 'Pair first-years with seniors',
    'category_id', tests.id('category:other'), 'status_id', tests.id('status:proposed'),
    'target_date', '2026-12-01',
    'lead', jsonb_build_object('kind', 'committee', 'id', tests.id('committee:aa'))));
select tests.act_as_owner();

select is((select s.created_initiative_id from public.minutes_suggestions s where s.id = tests.id('s_ini')),
  (select i.id from public.initiatives i where i.title = 'Launch a mentoring programme'),
  'a committee member who can create initiatives accepts one, and the suggestion links to it');
select is((select i.originating_member_id from public.initiatives i where i.title = 'Launch a mentoring programme'),
  tests.id('member:aa_roster'), 'the initiative is originated by whoever accepted it');
select is((select count(*) from public.audit_log a join public.initiatives i on i.id = a.entity_id
  where i.title = 'Launch a mentoring programme' and a.table_name = 'initiatives' and a.action = 'insert'), 1::bigint,
  'the changelog records its creation, as for any new initiative');
select is((select count(*) from public.initiative_owners o join public.initiatives i on i.id = o.initiative_id
  where i.title = 'Launch a mentoring programme' and o.role = 'lead' and o.committee_id = tests.id('committee:aa')), 1::bigint,
  'the committee leads it');

-- Rejecting the last one finishes the review -------------------------------------------------

select lives_ok($$select tests.run_as('senator', $q$update public.minutes_suggestions set status = 'rejected' where id = tests.id('s_room')$q$)$$,
  'a suggestion can be rejected');
select is((select status::text from public.meeting_minutes where id = tests.id('min')), 'reviewed',
  'with nothing pending the minutes are reviewed');

select * from finish();
rollback;
