-- Task 15.1: Leadership can remove minutes.
--
-- public.remove_minutes deletes a set of minutes, its suggestions (pending and decided) and,
-- for an uploaded file, its documents row and the record links that attached it. Only
-- Leadership may call it. Tasks and initiatives already made from accepted suggestions stay,
-- carrying their source line as text. The removal is written to the audit log.
begin;
\ir fixtures/rls.psql
select plan(35);

do $fixture$
begin
  perform tests.add_member('aa_roster');
  perform tests.assign('aa_roster', 'caucus');
  insert into public.committee_memberships (committee_id, member_id)
    values (tests.id('committee:aa'), tests.id('member:aa_roster'));
end
$fixture$;

create function tests.text_as(p_key text, p_sql text)
returns text
language plpgsql
as $$
declare
  v_value text;
begin
  perform tests.act_as(p_key);
  execute p_sql into v_value;
  perform tests.act_as_owner();
  return v_value;
end
$$;

-- Fixtures: file minutes with a pending, an accepted task, an accepted initiative and a
-- rejected suggestion; pasted-text minutes with one pending suggestion; minutes to keep.
do $fixture$
declare
  v_doc uuid := gen_random_uuid();
begin
  perform tests.put('doc', v_doc);
  perform tests.act_as('senator');
  perform public.create_minutes(tests.id('committee:aa'), date '2026-10-10', 'Zephyr file minutes', 'm', null,
    jsonb_build_object('id', v_doc, 'title', 'Zephyr file minutes', 'storage_path', v_doc::text || '/minutes.pdf',
                       'mime_type', 'application/pdf', 'size_bytes', 2048),
    jsonb_build_array(
      jsonb_build_object('kind', 'task', 'title', 'Zephyr accepted task'),
      jsonb_build_object('kind', 'initiative', 'title', 'Zephyr accepted initiative'),
      jsonb_build_object('kind', 'task', 'title', 'Zephyr rejected task'),
      jsonb_build_object('kind', 'task', 'title', 'Zephyr pending task')));
  perform public.create_minutes(tests.id('committee:aa'), date '2026-10-11', 'Zephyr text minutes', 'm',
    'Someone will do something.', null,
    jsonb_build_array(jsonb_build_object('kind', 'task', 'title', 'Zephyr text task')));
  perform public.create_minutes(tests.id('committee:aa'), date '2026-10-12', 'Keep these minutes', 'm',
    'Keep me.', null, jsonb_build_array(jsonb_build_object('kind', 'task', 'title', 'Keep task')));
  perform tests.act_as_owner();
end
$fixture$;
select tests.put('min_file', id) from public.meeting_minutes where title = 'Zephyr file minutes';
select tests.put('min_text', id) from public.meeting_minutes where title = 'Zephyr text minutes';
select tests.put('min_keep', id) from public.meeting_minutes where title = 'Keep these minutes';
select tests.put('s_task', id) from public.minutes_suggestions where title = 'Zephyr accepted task';
select tests.put('s_ini', id) from public.minutes_suggestions where title = 'Zephyr accepted initiative';
select tests.put('s_rej', id) from public.minutes_suggestions where title = 'Zephyr rejected task';

select tests.act_as('senator');
select kind, id, ref from public.accept_minutes_suggestion(tests.id('s_task'),
  jsonb_build_object('title', 'Zephyr accepted task', 'owner_member_id', tests.id('member:other'), 'due_date', '2026-10-30'),
  jsonb_build_object('title', 'Zephyr accepted task',
    'details', E'Reading period\n\nFrom the Academic Affairs minutes of October 10, 2026.',
    'owner_id', tests.id('member:other'), 'due_date', '2026-10-30'));
select kind, id, ref from public.accept_minutes_suggestion(tests.id('s_ini'), '{}'::jsonb,
  jsonb_build_object('title', 'Zephyr accepted initiative', 'description', 'Pair first-years',
    'category_id', tests.id('category:other'), 'status_id', tests.id('status:proposed'),
    'target_date', '2026-12-01', 'notes', 'From the Academic Affairs minutes of October 10, 2026.',
    'lead', jsonb_build_object('kind', 'committee', 'id', tests.id('committee:aa'))));
update public.minutes_suggestions set status = 'rejected' where id = tests.id('s_rej');
select tests.act_as_owner();

-- The file is attached to an initiative too, and sits in Storage.
insert into public.record_links (a_type, a_id, b_type, b_id, created_by)
  values ('initiative', tests.id('ini_aa'), 'document', tests.id('doc'), tests.id('member:senator'));
insert into storage.objects (bucket_id, name, owner_id)
  values ('documents', tests.id('doc') || '/minutes.pdf', tests.id('user:senator')::text);

select is((select count(*) from public.minutes_suggestions where minutes_id = tests.id('min_file')), 4::bigint,
  'control: the file minutes have four suggestions (pending, accepted x2, rejected)');
select is((select count(*) from public.minutes_suggestions where minutes_id = tests.id('min_file') and status = 'accepted'), 2::bigint,
  'control: two of them are accepted');

-- Everyone but Leadership is refused -----------------------------------------------------------

select throws_ok($$select tests.run_as('senator', $q$select * from public.remove_minutes(tests.id('min_file'))$q$)$$,
  '42501', null, 'the Senator who uploaded the minutes cannot remove them');
select throws_ok($$select tests.run_as('committee_lead', $q$select * from public.remove_minutes(tests.id('min_file'))$q$)$$,
  '42501', null, 'nor the committee Chair');
select throws_ok($$select tests.run_as('aa_roster', $q$select * from public.remove_minutes(tests.id('min_file'))$q$)$$,
  '42501', null, 'nor a committee member');
select throws_ok($$select tests.run_as('executive', $q$select * from public.remove_minutes(tests.id('min_file'))$q$)$$,
  '42501', null, 'nor an Executive');
select throws_ok($$select tests.run_as('viewer', $q$select * from public.remove_minutes(tests.id('min_file'))$q$)$$,
  '42501', null, 'nor a Viewer');
select throws_ok($$select tests.run_as('other', $q$select * from public.remove_minutes(tests.id('min_file'))$q$)$$,
  '42501', null, 'nor a Senator with no tie to the minutes');
select throws_ok($$select tests.run_as('deactivated', $q$select * from public.remove_minutes(tests.id('min_file'))$q$)$$,
  '42501', null, 'nor a deactivated member');
select throws_ok($$select tests.run_as('anon', $q$select * from public.remove_minutes(tests.id('min_file'))$q$)$$,
  '42501', null, 'nor anonymous callers');
select ok(not tests.can_as('senator', $q$delete from public.meeting_minutes where id = tests.id('min_file')$q$),
  'and there is no direct delete route for the uploader either');
select is((select count(*) from public.meeting_minutes where id = tests.id('min_file')), 1::bigint,
  'the minutes are still there after every refusal');

-- Leadership removes the file minutes -----------------------------------------------------------

select is(
  tests.text_as('leadership', $q$select storage_path from public.remove_minutes(tests.id('min_file'))$q$),
  tests.id('doc')::text || '/minutes.pdf',
  'Leadership removes them and gets the stored file''s path back');

select is((select count(*) from public.meeting_minutes where id = tests.id('min_file')), 0::bigint, 'the minutes row is gone');
select is((select count(*) from public.minutes_suggestions where minutes_id = tests.id('min_file')), 0::bigint,
  'so are its suggestions, pending and decided');
select is((select count(*) from public.minutes_suggestions where title like 'Zephyr %' and title <> 'Zephyr text task'), 0::bigint,
  'none of them is left behind under any other minutes');
select is((select count(*) from public.documents where id = tests.id('doc')), 0::bigint, 'the minutes'' documents row is gone');
select is((select count(*) from public.record_links where (a_type = 'document' and a_id = tests.id('doc'))
  or (b_type = 'document' and b_id = tests.id('doc'))), 0::bigint, 'and so is the link that attached it to an initiative');
select is((select count(*) from public.initiatives where id = tests.id('ini_aa')), 1::bigint, 'the linked initiative itself stays');

select is((select count(*) from public.tasks where title = 'Zephyr accepted task'), 1::bigint,
  'a task made from an accepted suggestion stays');
select ok((select t.details like '%From the Academic Affairs minutes of October 10, 2026.%' from public.tasks t
  where t.title = 'Zephyr accepted task'), 'with its source line kept as text');
select is((select count(*) from public.initiatives where title = 'Zephyr accepted initiative'), 1::bigint,
  'an initiative made from an accepted suggestion stays');
select ok((select i.notes like '%From the Academic Affairs minutes of October 10, 2026.%' from public.initiatives i
  where i.title = 'Zephyr accepted initiative'), 'with its source line kept in its notes');

select is((select count(*) from public.meeting_minutes where id in (tests.id('min_text'), tests.id('min_keep'))), 2::bigint,
  'other minutes are not touched');
select is((select count(*) from public.minutes_suggestions where minutes_id in (tests.id('min_text'), tests.id('min_keep'))), 2::bigint,
  'nor their suggestions');

-- The audit trail -----------------------------------------------------------------------------

select is((select count(*) from public.audit_log where entity_type = 'minutes' and entity_id = tests.id('min_file')
  and action = 'delete' and actor_id = tests.id('member:leadership') and old_display = 'Zephyr file minutes'), 1::bigint,
  'the removal is in the audit log with who removed what');
select is((select (old_value ->> 'suggestions')::int || '/' || (old_value ->> 'accepted')::int
  from public.audit_log where entity_type = 'minutes' and entity_id = tests.id('min_file')), '4/2',
  'and how many suggestions it took with it');
select ok(tests.can_as('leadership', $q$select 1 from public.audit_log where entity_type = 'minutes'$q$),
  'Leadership reads that audit entry');
select ok(not tests.can_as('senator', $q$select 1 from public.audit_log where entity_type = 'minutes'$q$),
  'a Senator does not');

-- Gone from search and from every list -------------------------------------------------------

select is(tests.count_as('leadership', $q$select count(*) from public.search_minutes('Zephyr file')$q$), 0::bigint,
  'the removed minutes no longer turn up in search');
select is(tests.count_as('leadership', $q$select count(*) from public.search_minutes('Zephyr text')$q$), 1::bigint,
  'control: minutes that were not removed still do');

-- Pasted-text minutes, and a second removal ------------------------------------------------------

select ok(tests.text_as('leadership', $q$select coalesce(storage_path, 'none') from public.remove_minutes(tests.id('min_text'))$q$) = 'none',
  'removing pasted-text minutes returns no file path');
select is((select count(*) from public.meeting_minutes where id = tests.id('min_text')), 0::bigint, 'and removes them');
select throws_ok($$select tests.run_as('leadership', $q$select * from public.remove_minutes(tests.id('min_file'))$q$)$$,
  'P0002', null, 'removing the same minutes again says they were not found');
select throws_ok($$select tests.run_as('leadership', $q$select * from public.remove_minutes(gen_random_uuid())$q$)$$,
  'P0002', null, 'as does an id that never existed');

select * from finish();
rollback;
