-- Task 12.1: meeting minutes and the suggestions extracted from them.
--
-- Minutes are read by the member who uploaded them, anyone affiliated with the minutes'
-- committee (a position or the roster, ended memberships excluded) and Leadership. Their
-- file follows the same rule, and linking it to an initiative does not widen it. Saving is
-- one transaction (public.create_minutes). Decisions on suggestions are final and stamped
-- by the database. Usage rows carry a feature and share one monthly count with autofill.
begin;
\ir fixtures/rls.psql
select plan(96);

-- Extra actors: aa_roster (Senator tier, on the Academic Affairs roster), aa_viewer (Viewer
-- tier, on its roster), aa_left (left the roster yesterday).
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
  perform tests.add_member('aa_left');
  perform tests.assign('aa_left', 'caucus');
  insert into public.committee_memberships (committee_id, member_id, joined_at, left_at)
    values (tests.id('committee:aa'), tests.id('member:aa_left'), now() - interval '30 days', now() - interval '1 day');
end
$fixture$;

-- Saving ---------------------------------------------------------------------------------

-- The Senator uploads Academic Affairs minutes as pasted text with two suggestions.
select lives_ok($$select tests.run_as('senator', $q$
  select public.create_minutes(
    tests.id('committee:aa'), date '2026-09-12', 'AA, September 12', 'claude-sonnet-5-5',
    'Jordan will email the Registrar. A campaign to publish course evaluations was agreed.', null,
    jsonb_build_array(
      jsonb_build_object('kind', 'task', 'title', 'Email the Registrar', 'description', 'Reading period',
        'proposed_owner_member_id', tests.id('member:other')::text, 'proposed_due_date', '2026-09-26',
        'committee_id', tests.id('committee:aa')::text, 'source_excerpt', 'Jordan will email the Registrar.'),
      jsonb_build_object('kind', 'initiative', 'title', 'Publish course evaluations',
        'proposed_owner_text', 'Maya Chen', 'committee_id', tests.id('committee:aa')::text)))
$q$)$$, 'a Senator saves minutes with their suggestions in one call');

select tests.put('min_aa', id) from public.meeting_minutes where title = 'AA, September 12';
select tests.put('sug_task', id) from public.minutes_suggestions where title = 'Email the Registrar';
select tests.put('sug_ini', id) from public.minutes_suggestions where title = 'Publish course evaluations';

select is((select count(*) from public.minutes_suggestions where minutes_id = tests.id('min_aa')), 2::bigint,
  'both suggestions were stored');
select is((select status::text from public.meeting_minutes where id = tests.id('min_aa')), 'needs_review',
  'the minutes await review');
select is((select uploaded_by from public.meeting_minutes where id = tests.id('min_aa')), tests.id('member:senator'),
  'filed under the uploader');
select is((select array_agg(sort_order order by sort_order) from public.minutes_suggestions where minutes_id = tests.id('min_aa')),
  array[0, 1], 'in the order the model gave them');
select is((select status::text from public.minutes_suggestions where id = tests.id('sug_task')), 'pending',
  'every suggestion starts pending');

select throws_ok($$select tests.run_as('senator', $q$
  select public.create_minutes(tests.id('committee:aa'), date '2026-09-13', 'Half saved', 'm', 'text', null,
    jsonb_build_array(
      jsonb_build_object('kind', 'task', 'title', 'Fine'),
      jsonb_build_object('kind', 'bogus', 'title', 'Bad kind')))
$q$)$$, '22P02', null, 'an invalid suggestion fails the call');
select is((select count(*) from public.meeting_minutes where title = 'Half saved'), 0::bigint,
  'and leaves no minutes behind (all or nothing)');

select throws_ok($$select tests.run_as('senator', $q$
  select public.create_minutes(tests.id('committee:aa'), date '2026-09-13', 'Both sources', 'm', 'text',
    jsonb_build_object('id', gen_random_uuid(), 'title', 't', 'storage_path', 'x/y.pdf', 'mime_type', 'application/pdf', 'size_bytes', 1),
    '[]'::jsonb)
$q$)$$, '22023', null, 'a file and pasted text together are refused');
select throws_ok($$select tests.run_as('senator', $q$
  select public.create_minutes(tests.id('committee:aa'), date '2026-09-13', 'No source', 'm', null, null, '[]'::jsonb)
$q$)$$, '22023', null, 'neither a file nor text is refused');

-- No suggestions: reviewed at once. A file: its documents row is saved with the minutes.
do $fixture$
declare
  v_doc uuid := gen_random_uuid();
begin
  perform tests.put('doc_minutes', v_doc);
  perform tests.act_as('senator');
  perform public.create_minutes(tests.id('committee:aa'), date '2026-09-19', 'AA, September 19 (file)', 'm', null,
    jsonb_build_object('id', v_doc, 'title', 'AA, September 19 (file)', 'storage_path', v_doc::text || '/minutes.pdf',
                       'mime_type', 'application/pdf', 'size_bytes', 2048),
    '[]'::jsonb);
  perform tests.act_as_owner();
end
$fixture$;
select is((select status::text from public.meeting_minutes where title = 'AA, September 19 (file)'), 'reviewed',
  'minutes with nothing to review are reviewed');
select is((select document_id from public.meeting_minutes where title = 'AA, September 19 (file)'), tests.id('doc_minutes'),
  'the file''s documents row is saved with the minutes');
select is((select uploaded_by from public.documents where id = tests.id('doc_minutes')), tests.id('member:senator'),
  'uploaded by the same member');

-- Who can read the minutes, their suggestions, and the file ---------------------------------

create table tests.minutes_matrix (
  ord serial primary key,
  actor text not null,
  expect_minutes boolean not null,
  expect_file boolean not null
);
insert into tests.minutes_matrix (actor, expect_minutes, expect_file) values
  ('senator', true, true),         -- uploaded them
  ('committee_lead', true, true),  -- chairs Academic Affairs
  ('aa_roster', true, true),       -- on the roster
  ('aa_viewer', true, true),       -- Viewer tier, on the roster
  ('leadership', true, true),
  ('lead_ss', false, false),       -- chairs another committee
  ('other', false, false),
  ('executive', false, false),
  ('viewer', false, false),
  ('multi', false, false),
  ('nopos', false, false),
  ('aa_left', false, false),       -- left the roster
  ('deactivated', false, false),
  ('invited', false, false),
  ('anon', false, false);

select ok(tests.can_as(m.actor, $q$select 1 from public.meeting_minutes where id = tests.id('min_aa')$q$) = m.expect_minutes,
  m.actor || (case when m.expect_minutes then ' reads' else ' does not read' end) || ' the minutes')
from tests.minutes_matrix m order by m.ord;

select ok(tests.can_as(m.actor, $q$select 1 from public.minutes_suggestions where id = tests.id('sug_task')$q$) = m.expect_minutes,
  m.actor || (case when m.expect_minutes then ' reads' else ' does not read' end) || ' the suggestions')
from tests.minutes_matrix m where m.actor in ('senator', 'aa_roster', 'lead_ss', 'viewer', 'anon') order by m.ord;

select ok(tests.can_as(m.actor, $q$select 1 from public.documents where id = tests.id('doc_minutes')$q$) = m.expect_file,
  m.actor || (case when m.expect_file then ' reads' else ' does not read' end) || ' the minutes file')
from tests.minutes_matrix m where m.actor in ('senator', 'committee_lead', 'aa_viewer', 'leadership', 'lead_ss', 'other', 'viewer', 'aa_left') order by m.ord;

select ok(tests.owner_can('lead_ss', $q$select 1 from public.meeting_minutes where id = tests.id('min_aa')$q$),
  'control: the same read as postgres finds the minutes');

-- A file follows its minutes even when linked to a record everyone reads.
insert into public.record_links (a_type, a_id, b_type, b_id, created_by)
  values ('initiative', tests.id('ini_aa'), 'document', tests.id('doc_minutes'), tests.id('member:senator'));
select ok(not tests.can_as('viewer', $q$select 1 from public.documents where id = tests.id('doc_minutes')$q$),
  'linking the minutes file to an initiative does not make it public');
select ok(not tests.can_as('other', $q$select 1 where private.can_read_document(tests.id('doc_minutes'))$q$),
  'and the helper agrees');
select ok(tests.can_as('aa_roster', $q$select 1 where private.can_read_document(tests.id('doc_minutes'))$q$),
  'the committee still reads it');
-- The stored object follows the same rule (storage.objects policy, can_read_document_object).
insert into storage.objects (bucket_id, name, owner_id)
  values ('documents', tests.id('doc_minutes') || '/minutes.pdf', tests.id('user:senator')::text);
create function tests.sees_minutes_object(p_key text) returns boolean
language sql as $f$ select tests.can_as(p_key, format($q$select 1 from storage.objects where bucket_id = 'documents' and name = '%s/minutes.pdf'$q$, tests.id('doc_minutes'))) $f$;
select ok(not tests.sees_minutes_object('other'), 'an unaffiliated member cannot read the minutes file object');
select ok(not tests.sees_minutes_object('viewer')
      and tests.can_as('viewer', $q$select 1 from public.initiatives where id = tests.id('ini_aa')$q$),
  'nor can a member who reads the initiative the minutes are linked to');
select ok(tests.sees_minutes_object('aa_roster'), 'an affiliated member reads the file object');
select ok(tests.sees_minutes_object('senator'), 'so does the uploader');
select ok(tests.sees_minutes_object('leadership'), 'and Leadership');
select ok(not tests.sees_minutes_object('anon'), 'but anon does not');

select ok(tests.can_as('viewer', $q$select 1 from public.documents where id = tests.id('doc_other')$q$),
  'control: an ordinary document attached to an initiative is still readable by everyone');

-- Who can add and change ------------------------------------------------------------------

select ok(not tests.can_as('viewer', $q$insert into public.meeting_minutes (committee_id, meeting_date, title, pasted_text, model)
  values (tests.id('committee:aa'), current_date, 'Viewer minutes', 'text', 'm')$q$),
  'a Viewer cannot add minutes');
select ok(tests.owner_can('viewer', $q$insert into public.meeting_minutes (committee_id, meeting_date, title, pasted_text, model)
  values (tests.id('committee:aa'), current_date, 'Viewer minutes', 'text', 'm')$q$),
  'control: the same insert works as postgres');
select ok(tests.can_as('executive', $q$insert into public.meeting_minutes (committee_id, meeting_date, title, pasted_text, model)
  values (tests.id('committee:aa'), current_date, 'Exec minutes', 'text', 'm')$q$),
  'an Executive-tier member who can log records can add minutes');
select ok(not tests.can_as('senator', $q$insert into public.meeting_minutes (committee_id, meeting_date, title, pasted_text, model, uploaded_by)
  values (tests.id('committee:aa'), current_date, 'Forged', 'text', 'm', tests.id('member:other'))$q$),
  'minutes can''t be filed under another member');
select ok(not tests.can_as('senator', $q$insert into public.meeting_minutes (committee_id, meeting_date, title, document_id, model)
  values (tests.id('committee:aa'), current_date, 'Borrowed file', tests.id('doc_other'), 'm')$q$),
  'minutes can''t take over a document someone else uploaded');
select ok(tests.owner_can('senator', $q$insert into public.meeting_minutes (committee_id, meeting_date, title, document_id, model)
  values (tests.id('committee:aa'), current_date, 'Borrowed file', tests.id('doc_other'), 'm')$q$),
  'control: the same insert works as postgres');
select throws_ok($$insert into public.meeting_minutes (committee_id, meeting_date, title, model)
  values (tests.id('committee:aa'), current_date, 'No source', 'm')$$, '23514', null,
  'minutes need a file or text');
select ok(not tests.can_as('other', $q$insert into public.minutes_suggestions (minutes_id, kind, title)
  values (tests.id('min_aa'), 'task', 'Slipped in')$q$),
  'only the uploader adds suggestions to their minutes');
select ok(tests.owner_can('other', $q$insert into public.minutes_suggestions (minutes_id, kind, title)
  values (tests.id('min_aa'), 'task', 'Slipped in')$q$),
  'control: the same insert works as postgres');

select ok(tests.can_as('senator', $q$update public.meeting_minutes set title = 'AA, Sept 12' where id = tests.id('min_aa')$q$),
  'the uploader renames their minutes');
select ok(not tests.can_as('aa_roster', $q$update public.meeting_minutes set title = 'Renamed' where id = tests.id('min_aa')$q$),
  'a committee member cannot');
select ok(tests.can_as('leadership', $q$update public.meeting_minutes set title = 'Renamed' where id = tests.id('min_aa')$q$),
  'Leadership can');
select throws_ok($$select tests.run_as('senator', $q$update public.meeting_minutes set status = 'reviewed' where id = tests.id('min_aa')$q$)$$,
  '42501', null, 'the status is not client-writable');
select throws_ok($$select tests.run_as('senator', $q$delete from public.meeting_minutes where id = tests.id('min_aa')$q$)$$,
  '42501', null, 'minutes are kept, not deleted');
select throws_ok($$select tests.run_as('senator', $q$delete from public.minutes_suggestions where id = tests.id('sug_task')$q$)$$,
  '42501', null, 'so are suggestions');

-- Deciding suggestions ---------------------------------------------------------------------

select ok(not tests.can_as('aa_viewer', $q$update public.minutes_suggestions set status = 'rejected' where id = tests.id('sug_task')$q$),
  'a Viewer-tier committee member reads but cannot decide');
select ok(not tests.can_as('lead_ss', $q$update public.minutes_suggestions set status = 'rejected' where id = tests.id('sug_task')$q$),
  'another committee''s chair cannot');
select ok(tests.owner_can('lead_ss', $q$update public.minutes_suggestions set status = 'rejected' where id = tests.id('sug_task')$q$),
  'control: the same update works as postgres');
select ok(tests.can_as('aa_roster', $q$update public.minutes_suggestions set title = 'Email the Registrar today', proposed_due_date = '2026-09-30' where id = tests.id('sug_task')$q$),
  'a committee member who can log records edits a pending suggestion');
select throws_ok($$select tests.run_as('senator', $q$update public.minutes_suggestions set decided_by = tests.id('member:senator') where id = tests.id('sug_task')$q$)$$,
  '42501', null, 'who and when a decision was made are not client-writable');
select throws_ok($$select tests.run_as('senator', $q$update public.minutes_suggestions set minutes_id = tests.id('min_aa'), kind = 'initiative' where id = tests.id('sug_task')$q$)$$,
  '42501', null, 'a suggestion''s kind and minutes are fixed');

-- Accepting and the created_* links belong to public.accept_minutes_suggestion alone.
select throws_ok($$select tests.run_as('committee_lead', $q$update public.minutes_suggestions set status = 'accepted' where id = tests.id('sug_task')$q$)$$,
  '42501', null, 'a client cannot mark a suggestion accepted directly');
select throws_ok($$select tests.run_as('committee_lead', $q$update public.minutes_suggestions set created_task_id = tests.id('task_own:senator') where id = tests.id('sug_task')$q$)$$,
  '42501', null, 'nor link it to a task');
select throws_ok($$select tests.run_as('committee_lead', $q$update public.minutes_suggestions set created_initiative_id = tests.id('ini_aa') where id = tests.id('sug_ini')$q$)$$,
  '42501', null, 'nor to an initiative');
select throws_ok($$select tests.run_as('committee_lead', $q$update public.minutes_suggestions set status = 'accepted', created_task_id = tests.id('task_own:senator') where id = tests.id('sug_task')$q$)$$,
  '42501', null, 'nor both at once');
select is((select status::text from public.minutes_suggestions where id = tests.id('sug_task')), 'pending',
  'the suggestion is still pending after those attempts');
select throws_ok($$select tests.run_as('aa_viewer', $q$select private.mark_minutes_suggestion_accepted(tests.id('sug_task'), tests.id('task_own:senator'), null, '{}')$q$)$$,
  '42501', null, 'the accept helper refuses a member who may not decide');
select throws_ok($$select tests.run_as('committee_lead', $q$select private.mark_minutes_suggestion_accepted(tests.id('sug_task'), tests.id('ini_aa'), null, '{}')$q$)$$,
  '22023', null, 'and a link to something that is not a task');

-- The committee chair accepts the task (a created task is linked), then rejects the initiative.
do $fixture$
begin
  perform tests.act_as('committee_lead');
  perform public.accept_minutes_suggestion(tests.id('sug_task'), '{}'::jsonb,
    jsonb_build_object('title', 'Email the Registrar today', 'owner_id', tests.id('member:other')::text,
                       'due_date', '2026-09-30'));
  perform tests.act_as_owner();
end
$fixture$;
select is((select status::text from public.minutes_suggestions where id = tests.id('sug_task')), 'accepted',
  'a suggestion can be accepted and linked to its task');
select is((select decided_by from public.minutes_suggestions where id = tests.id('sug_task')), tests.id('member:committee_lead'),
  'stamped with who decided');
select ok((select decided_at is not null from public.minutes_suggestions where id = tests.id('sug_task')),
  'and when');
select is((select status::text from public.meeting_minutes where id = tests.id('min_aa')), 'needs_review',
  'the minutes stay open while one suggestion is pending');
select ok(not tests.can_as('committee_lead', $q$update public.minutes_suggestions set status = 'rejected' where id = tests.id('sug_task')$q$),
  'a decided suggestion cannot be edited again by a client');
select throws_ok($$update public.minutes_suggestions set status = 'pending' where id = tests.id('sug_task')$$, '23514', null,
  'nor reopened, even by the database owner');
select throws_ok($$update public.minutes_suggestions set created_initiative_id = tests.id('ini_aa') where id = tests.id('sug_task')$$,
  '23514', null, 'a task suggestion can''t link an initiative');
select throws_ok($$update public.minutes_suggestions set created_task_id = tests.id('task_own:senator') where id = tests.id('sug_ini')$$,
  '23514', null, 'and a suggestion that is not accepted links nothing');

do $fixture$
begin
  perform tests.act_as('committee_lead');
  update public.minutes_suggestions set status = 'rejected' where id = tests.id('sug_ini');
  perform tests.act_as_owner();
end
$fixture$;
select is((select status::text from public.meeting_minutes where id = tests.id('min_aa')), 'reviewed',
  'deciding the last suggestion marks the minutes reviewed, though the decider cannot edit the minutes');

-- Shared usage table ------------------------------------------------------------------------

update public.settings set autofill_enabled = true, autofill_monthly_limit = 5;
delete from public.autofill_calls;
select lives_ok($$select tests.run_as('senator', 'insert into public.autofill_calls (model, succeeded) values (''claude-haiku-5-5'', true)')$$,
  'autofill still logs without naming a feature');
select lives_ok($$select tests.run_as('senator', 'insert into public.autofill_calls (feature, model, succeeded, input_tokens, output_tokens) values (''minutes'', ''claude-sonnet-5-5'', true, 4200, 600)')$$,
  'minutes logs under its own feature');
select is((select feature from public.autofill_calls where model = 'claude-haiku-5-5'), 'autofill',
  'the feature defaults to autofill');
select is(tests.count_as('senator', 'select calls from public.autofill_gate()'), 2::bigint,
  'the gate counts both features toward one monthly limit');
select throws_ok($$select tests.run_as('senator', 'insert into public.autofill_calls (feature, model, succeeded) values (''other'', ''m'', true)')$$,
  '23514', null, 'an unknown feature is refused');

-- Anonymous and unauthenticated callers ---------------------------------------------------

select throws_ok($$select tests.run_as('anon', $q$select public.create_minutes(tests.id('committee:aa'), current_date, 't', 'm', 'x', null, '[]')$q$)$$,
  '42501', null, 'anonymous callers cannot save minutes');
select ok(not tests.can_as('anon', 'select 1 from public.meeting_minutes'),
  'or read them');

select * from finish();
rollback;
