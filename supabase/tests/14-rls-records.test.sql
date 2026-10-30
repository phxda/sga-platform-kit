-- Task 1.3: directory, communications, tasks, decisions, documents, links and Storage
-- (ARCHITECTURE.md 5.3, 5.6, 5.8): who edits what they logged, task visibility, documents
-- that follow their record, and files that follow their document.
begin;
\ir fixtures/rls.psql
select plan(72);

-- Directory -------------------------------------------------------------------------------------

select ok(tests.can_as('executive', $$update public.contacts set title = 'Dean of Students' where id = tests.id('con_1')$$),
  'the directory is shared: any logger updates a contact someone else added');
select ok(tests.can_as('senator', $$update public.departments set phone = '410-555-0100' where id = tests.id('dep_1')$$),
  'and a department');
select ok(not tests.can_as('viewer', $$update public.contacts set title = 'x' where id = tests.id('con_1')$$),
  'a Viewer cannot edit the directory');
select ok(not tests.can_as('leadership', $$delete from public.contacts where id = tests.id('con_1')$$),
  'contacts are archived, not deleted');
select ok(not tests.can_as('leadership', $$delete from public.departments where id = tests.id('dep_1')$$),
  'departments are archived, not deleted');
select ok(not tests.can_as('senator', $$update public.relationship_owners set ended_at = now()
  where id = tests.id('rel_owner:other')$$), 'a Senator cannot end a liaison');
select ok(not tests.can_as('committee_lead', $$update public.relationship_owners set assigned_by = tests.id('member:other')
  where id = tests.id('rel_owner:other')$$), 'assigned_by is not writable');

-- Communications ---------------------------------------------------------------------------------

-- Responsible member who did not log it.
update public.communications set responsible_member_id = tests.id('member:senator') where id = tests.id('com_other');
select ok(tests.can_as('senator', $$update public.communications set summary = 'Added notes' where id = tests.id('com_other')$$),
  'the responsible member edits a communication someone else logged');
update public.communications set responsible_member_id = tests.id('member:other') where id = tests.id('com_other');
select ok(not tests.can_as('senator', $$update public.communications set summary = 'x' where id = tests.id('com_other')$$),
  'once no longer responsible, they cannot');

-- Participants.
select ok(not tests.can_as('executive', $$insert into public.communication_participants (communication_id, member_id)
  values (tests.id('com_other'), tests.id('member:executive'))$$),
  'a member cannot add themselves as a participant to gain edit rights');
insert into public.communication_participants (communication_id, member_id)
values (tests.id('com_other'), tests.id('member:executive'));
select ok(tests.can_as('executive', $$update public.communications set summary = 'From my notes' where id = tests.id('com_other')$$),
  'a participant edits the communication');
select ok(tests.can_as('executive', $$insert into public.communication_responses (communication_id, summary)
  values (tests.id('com_other'), 'Dean agreed to meet')$$), 'and records a response');
select ok(tests.can_as('executive', $$insert into public.communication_commitments (communication_id, party, description)
  values (tests.id('com_other'), 'external', 'Dean will share the budget')$$), 'and a commitment');
select ok(tests.can_as('executive', $$delete from public.communication_participants
  where communication_id = tests.id('com_other') and member_id = tests.id('member:executive')$$),
  'and removes a participant');
select ok(not tests.can_as('viewer', $$update public.communications set summary = 'x' where id = tests.id('com_own:viewer')$$),
  'a Viewer cannot edit even a communication they are responsible for');

-- Children of a communication the caller cannot edit.
insert into public.communication_responses (communication_id, summary) values (tests.id('com_other'), 'Reply');
insert into public.communication_commitments (communication_id, party, description)
values (tests.id('com_other'), 'sga', 'Send the survey');
select ok(not tests.can_as('senator', $$insert into public.communication_responses (communication_id, summary)
  values (tests.id('com_other'), 'Fake reply')$$), 'a non-editor cannot add a response');
select ok(not tests.can_as('senator', $$update public.communication_responses set summary = 'x'
  where communication_id = tests.id('com_other')$$), 'nor change one');
select ok(not tests.can_as('senator', $$update public.communication_commitments set status = 'fulfilled'
  where communication_id = tests.id('com_other')$$), 'nor close a commitment');
select ok(not tests.can_as('senator', $$delete from public.communication_participants
  where communication_id = tests.id('com_other')$$), 'nor remove participants');
select ok(tests.can_as('leadership', $$update public.communication_commitments set status = 'fulfilled'
  where communication_id = tests.id('com_other')$$), 'Leadership can');
select ok(not tests.can_as('leadership', $$update public.communication_commitments set resolved_by = tests.id('member:other')
  where communication_id = tests.id('com_other')$$), 'resolved_by is not writable');
select ok(not tests.can_as('leadership', $$delete from public.communications where id = tests.id('com_other')$$),
  'communications are never deleted');
select ok(not tests.can_as('leadership', $$delete from public.communication_responses where communication_id = tests.id('com_other')$$),
  'nor their responses');

-- Tasks -------------------------------------------------------------------------------------------

select ok(tests.can_as('viewer', $$select 1 from public.tasks where id = tests.id('task_linked')$$),
  'a next action on an initiative is visible to everyone who reads records');
insert into public.tasks (title, owner_id, created_by, due_date)
values ('Assigned by senator', tests.id('member:other'), tests.id('member:senator'), current_date + 3);
select ok(tests.can_as('senator', $$select 1 from public.tasks where title = 'Assigned by senator'$$),
  'the creator sees a standalone task they assigned to someone else');
select ok(tests.can_as('other', $$select 1 from public.tasks where title = 'Assigned by senator'$$),
  'and so does its owner');
select ok(not tests.can_as('committee_lead', $$select 1 from public.tasks where title = 'Assigned by senator'$$),
  'but nobody else below Leadership');
select ok(tests.can_as('senator', $$update public.tasks set due_date = current_date + 10 where title = 'Assigned by senator'$$),
  'the creator updates it');
select ok(tests.can_as('viewer', $$update public.tasks set status = 'done' where id = tests.id('task_own:viewer')$$),
  'an owner closes their task whatever their tier');
select ok(tests.can_as('committee_lead', $$update public.tasks set status = 'done' where id = tests.id('task_linked')$$),
  'whoever can edit the linked initiative updates its next actions');
select ok(not tests.can_as('senator', $$update public.tasks set status = 'done' where id = tests.id('task_linked')$$),
  'others cannot');
insert into public.tasks (title, owner_id, created_by, due_date, communication_id)
values ('Follow-up on my meeting', tests.id('member:other'), tests.id('member:other'), current_date + 3,
        tests.id('com_own:senator'));
select ok(tests.can_as('senator', $$update public.tasks set due_date = current_date + 9
  where title = 'Follow-up on my meeting'$$), 'whoever can edit the linked communication updates its follow-ups');
select ok(not tests.can_as('viewer', $$insert into public.tasks (title, owner_id, due_date)
  values ('Viewer task', tests.id('member:viewer'), current_date + 1)$$), 'a Viewer cannot create tasks');
select ok(not tests.can_as('leadership', $$delete from public.tasks where id = tests.id('task_other')$$),
  'tasks are cancelled, not deleted');
select ok(not tests.can_as('senator', $$update public.tasks set closed_by = tests.id('member:other')
  where id = tests.id('task_own:senator')$$), 'closed_by is not writable');

-- Decisions -----------------------------------------------------------------------------------------

select ok(not tests.can_as('leadership', $$delete from public.decisions where id = tests.id('dec_other')$$),
  'decisions are never deleted');
select ok(not tests.can_as('executive', $$update public.decisions set created_by = tests.id('member:executive')
  where id = tests.id('dec_other')$$), 'nobody can claim a decision by rewriting created_by');

-- Documents ---------------------------------------------------------------------------------------

select ok(tests.can_as('viewer', $$select 1 from public.documents where id = tests.id('doc_other')$$),
  'a document attached to a record is readable by everyone who reads records');
select ok(not tests.can_as('senator', $$select 1 from public.documents where id = tests.id('doc_private')$$),
  'an unattached upload is not readable by other members');
select ok(tests.can_as('other', $$select 1 from public.documents where id = tests.id('doc_private')$$),
  'its uploader reads it');
select ok(tests.can_as('leadership', $$select 1 from public.documents where id = tests.id('doc_private')$$),
  'and Leadership');
select ok(not tests.can_as('senator', $$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('initiative', tests.id('ini_own:senator'), 'document', tests.id('doc_private'))$$),
  'nobody can publish someone else''s unattached upload by linking it');
select ok(tests.can_as('other', $$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('initiative', tests.id('ini_other'), 'document', tests.id('doc_private'))$$),
  'its uploader attaches it');
select ok(tests.can_as('other', $$update public.documents set title = 'Final' where id = tests.id('doc_private')$$),
  'the uploader renames their document');
select ok(not tests.can_as('leadership', $$delete from public.documents where id = tests.id('doc_other')$$),
  'documents are archived, not deleted');
select ok(not tests.can_as('other', $$update public.documents set uploaded_by = tests.id('member:senator')
  where id = tests.id('doc_private')$$), 'uploaded_by is not writable');

-- Record links -----------------------------------------------------------------------------------

insert into public.record_links (a_type, a_id, b_type, b_id, created_by)
values ('initiative', tests.id('ini_own:senator'), 'contact', tests.id('con_1'), tests.id('member:other'));
select ok(tests.can_as('senator', $$delete from public.record_links where a_id = tests.id('ini_own:senator')$$),
  'an editor of the initiative end removes a link someone else made');
select ok(not tests.can_as('senator', $$delete from public.record_links where id = tests.id('link_doc')$$),
  'a member who cannot edit either end cannot remove it');
select ok(tests.can_as('other', $$delete from public.record_links where id = tests.id('link_other')$$),
  'its creator removes it');
select ok(not tests.can_as('leadership', $$update public.record_links set note = 'x' where id = tests.id('link_other')$$),
  'links are never edited, only removed');

-- Storage: documents bucket -----------------------------------------------------------------------

-- A file in the folder of each fixture document, plus an upload not yet registered.
insert into storage.objects (bucket_id, name, owner_id) values
  ('documents', tests.id('doc_other') || '/agenda.pdf', tests.id('user:other')::text),
  ('documents', tests.id('doc_private') || '/draft.pdf', tests.id('user:other')::text),
  ('documents', '0b5f6ad6-9e34-4a8f-9f4e-3c7d2b1a0e11/unregistered.pdf', tests.id('user:senator')::text);

select ok(tests.can_as('senator', format($$insert into storage.objects (bucket_id, name, owner_id)
  values ('documents', '%s/minutes.pdf', '%s')$$, gen_random_uuid(), tests.id('user:senator'))),
  'a logger uploads into a new document folder');
select ok(not tests.can_as('viewer', format($$insert into storage.objects (bucket_id, name, owner_id)
  values ('documents', '%s/minutes.pdf', '%s')$$, gen_random_uuid(), tests.id('user:viewer'))),
  'a Viewer cannot upload');
select ok(not tests.can_as('senator', format($$insert into storage.objects (bucket_id, name, owner_id)
  values ('documents', '%s/replacement.pdf', '%s')$$, tests.id('doc_other'), tests.id('user:senator'))),
  'nobody uploads into another member''s document folder');
select ok(not tests.can_as('executive', $$insert into storage.objects (bucket_id, name, owner_id)
  values ('documents', '0b5f6ad6-9e34-4a8f-9f4e-3c7d2b1a0e11/mine.pdf', 'x')$$),
  'nor into a folder someone else has uploaded to');
select ok(not tests.can_as('senator', $$insert into storage.objects (bucket_id, name) values ('documents', 'loose.pdf')$$),
  'a file must sit in a document folder');

select is(tests.count_as('viewer', $$select count(*) from storage.objects where bucket_id = 'documents'$$), 1::bigint,
  'a Viewer reads only the file of the attached document');
select is(tests.count_as('senator', $$select count(*) from storage.objects where bucket_id = 'documents'$$), 2::bigint,
  'the uploader of an unregistered file also reads it');
select is(tests.count_as('leadership', $$select count(*) from storage.objects where bucket_id = 'documents'$$), 3::bigint,
  'Leadership reads every file');
select ok(not tests.can_as('executive', $$update storage.objects set metadata = '{}'
  where name like '0b5f6ad6-9e34-4a8f-9f4e-3c7d2b1a0e11/%'$$), 'nobody else replaces an unregistered upload');
select ok(not tests.can_as('senator', format($$update storage.objects set metadata = '{}' where name like '%s/%%'$$,
  tests.id('doc_other'))), 'a member cannot replace another member''s file');
select ok(tests.can_as('senator', $$update storage.objects set metadata = '{"v": 2}'
  where name like '0b5f6ad6-9e34-4a8f-9f4e-3c7d2b1a0e11/%'$$), 'the uploader replaces their unregistered upload');

-- Storage refuses SQL deletes unless this is set; the Storage API deletes the same way, under RLS.
select set_config('storage.allow_delete_query', 'true', true);
select ok(tests.can_as('other', format($$delete from storage.objects where name like '%s/%%'$$, tests.id('doc_private'))),
  'the uploader deletes their document''s file');
select ok(not tests.can_as('senator', format($$delete from storage.objects where name like '%s/%%'$$, tests.id('doc_other'))),
  'another member cannot delete it, even though they can read it');
select ok(tests.can_as('leadership', format($$delete from storage.objects where name like '%s/%%'$$, tests.id('doc_other'))),
  'Leadership can');

-- Once attached to a record, a file is kept: only Leadership deletes or replaces it.
select ok(not tests.can_as('other', format($$delete from storage.objects where name like '%s/%%'$$, tests.id('doc_other'))),
  'the uploader cannot delete the file of a document attached to a record');
select ok(not tests.can_as('other', format($$update storage.objects set metadata = '{"v": 3}' where name like '%s/%%'$$, tests.id('doc_other'))),
  'nor replace it');
insert into public.record_links (a_type, a_id, b_type, b_id, created_by)
  values ('initiative', tests.id('ini_other'), 'document', tests.id('doc_private'), tests.id('member:other'));
select ok(not tests.can_as('other', format($$delete from storage.objects where name like '%s/%%'$$, tests.id('doc_private'))),
  'attaching a document locks its file for the uploader');

-- Storage: branding bucket (D8) --------------------------------------------------------------------

insert into storage.objects (bucket_id, name) values ('branding', 'logo.png');
select ok(tests.can_as('anon', $$select 1 from storage.objects where bucket_id = 'branding'$$),
  'anyone can read the logo, signed in or not (sign-in page, emails)');
select ok(not tests.can_as('anon', $$select 1 from storage.objects where bucket_id = 'documents'$$),
  'anon reads no documents');
select ok(tests.can_as('leadership', $$insert into storage.objects (bucket_id, name) values ('branding', 'logo-2027.png')$$),
  'Leadership uploads a logo');
select ok(not tests.can_as('committee_lead', $$insert into storage.objects (bucket_id, name) values ('branding', 'mine.png')$$),
  'nobody else can');
select ok(not tests.can_as('senator', $$update storage.objects set metadata = '{}' where bucket_id = 'branding'$$),
  'nor replace it');

select * from finish();
rollback;
