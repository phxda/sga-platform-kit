-- Task 3.10: a document attached to an initiative is readable by exactly the people who can
-- read that initiative, both its row and its stored file; decisions follow the same readers.
begin;
\ir fixtures/rls.psql
select plan(33);

-- A file document uploaded by 'other', attached to an initiative, with its stored object.
-- A second one is uploaded but never attached.
select tests.put('doc_file', '7b000000-0000-4000-8000-000000000001'), tests.put('doc_loose', '7b000000-0000-4000-8000-000000000002');
insert into public.documents (id, title, kind, storage_path, mime_type, size_bytes, uploaded_by) values
  (tests.id('doc_file'), 'Proposal PDF', 'file', tests.id('doc_file') || '/proposal.pdf', 'application/pdf', 10, tests.id('member:other')),
  (tests.id('doc_loose'), 'Loose PDF', 'file', tests.id('doc_loose') || '/loose.pdf', 'application/pdf', 10, tests.id('member:other'));

insert into storage.objects (bucket_id, name, owner_id) values
  ('documents', tests.id('doc_file') || '/proposal.pdf', tests.id('user:other')::text),
  ('documents', tests.id('doc_loose') || '/loose.pdf', tests.id('user:other')::text);
insert into public.record_links (a_type, a_id, b_type, b_id, created_by)
values ('initiative', tests.id('ini_aa'), 'document', tests.id('doc_file'), tests.id('member:other'));

create function tests.sees_initiative(p_key text) returns boolean
language sql as $$ select tests.can_as(p_key, $q$select 1 from public.initiatives where id = tests.id('ini_aa')$q$) $$;
create function tests.sees_row(p_key text) returns boolean
language sql as $$ select tests.can_as(p_key, $q$select 1 from public.documents where id = tests.id('doc_file')$q$) $$;
create function tests.sees_object(p_key text) returns boolean
language sql as $$ select tests.can_as(p_key, format($q$select 1 from storage.objects where bucket_id = 'documents' and name = '%s/proposal.pdf'$q$, tests.id('doc_file'))) $$;
create function tests.sees_link(p_key text) returns boolean
language sql as $$ select tests.can_as(p_key, $q$select 1 from public.record_links where b_type = 'document' and b_id = tests.id('doc_file')$q$) $$;

-- Everyone who can see the initiative sees the attached document, its file and its link ------

select ok(tests.sees_initiative(k) and tests.sees_row(k) and tests.sees_object(k) and tests.sees_link(k),
  k || ' can read the initiative and its attached document, file and link')
from unnest(array['viewer', 'executive', 'senator', 'committee_lead', 'leadership', 'multi', 'lead_ss']) k;

-- ...and nobody else does: for every member, reading the document is the same as reading the initiative
select is(
  (select array_agg(k order by k) from unnest(array['viewer', 'executive', 'senator', 'committee_lead',
     'leadership', 'other', 'lead_ss', 'multi', 'nopos', 'invited', 'deactivated']) k
   where tests.sees_row(k) <> tests.sees_initiative(k) or tests.sees_object(k) <> tests.sees_initiative(k)),
  null::text[], 'no member reads the document or its file differently from the initiative');
select ok(not tests.sees_initiative('nopos') and not tests.sees_row('nopos') and not tests.sees_object('nopos'),
  'a member with no position sees neither the initiative nor the document');
select ok(not tests.sees_row('deactivated') and not tests.sees_object('deactivated'),
  'a deactivated member reads no attached document or file');
select ok(not tests.sees_row('invited') and not tests.sees_object('invited'),
  'an invited member who has not signed in reads no attached document or file');
select ok(not tests.can_as('anon', $$select 1 from public.documents$$)
      and not tests.can_as('anon', $$select 1 from storage.objects where bucket_id = 'documents'$$),
  'anon reads no documents or files');

-- Removing the link takes the document back to its uploader and Leadership --------------------

select tests.act_as_owner();
delete from public.record_links where b_type = 'document' and b_id = tests.id('doc_file');
select ok(not tests.sees_row('viewer') and not tests.sees_object('viewer') and not tests.sees_row('senator'),
  'once detached, other members no longer read the document or its file');
select ok(tests.sees_row('other') and tests.sees_object('other') and tests.sees_row('leadership')
      and tests.sees_object('leadership'), 'the uploader and Leadership still do');
insert into public.record_links (a_type, a_id, b_type, b_id, created_by)
values ('initiative', tests.id('ini_aa'), 'document', tests.id('doc_file'), tests.id('member:other'));

-- An upload that was never attached stays private ---------------------------------------------

select ok(not tests.can_as('viewer', format($$select 1 from storage.objects where name = '%s/loose.pdf'$$, tests.id('doc_loose'))),
  'an unattached upload is not readable by other members');
select ok(tests.can_as('other', format($$select 1 from storage.objects where name = '%s/loose.pdf'$$, tests.id('doc_loose'))),
  '...but its uploader reads it');

-- Attaching through the app's two steps ---------------------------------------------------------

select ok(tests.can_as('senator', format($$insert into storage.objects (bucket_id, name, owner_id)
  values ('documents', '%s/up.pdf', '%s')$$, '7a1c2e50-3b4d-4c5e-8f60-123456789abc', tests.id('user:senator'))),
  'step 1: a member who logs records uploads into a fresh folder');
select ok(not tests.can_as('viewer', format($$insert into storage.objects (bucket_id, name, owner_id)
  values ('documents', '%s/up.pdf', '%s')$$, '7a1c2e50-3b4d-4c5e-8f60-123456789abd', tests.id('user:viewer'))),
  '...a Viewer cannot');
select ok(tests.can_as('senator', $$insert into public.documents (id, title, kind, storage_path, mime_type, size_bytes)
  values ('7a1c2e50-3b4d-4c5e-8f60-123456789abc', 'Upload', 'file',
          '7a1c2e50-3b4d-4c5e-8f60-123456789abc/up.pdf', 'application/pdf', 5)$$),
  'step 2: the document row is saved with the uploader as owner');
select tests.act_as('senator');
select throws_ok($$insert into public.documents (id, title, kind, storage_path)
  values (gen_random_uuid(), 'Wrong folder', 'file', 'some-other-folder/up.pdf')$$, '23514', null,
  'a file must be stored in its own folder');
select throws_ok($$insert into public.documents (title, kind, url, storage_path)
  values ('Both', 'link', 'https://example.edu', 'x/y.pdf')$$, '23514', null, 'a document is a file or a link, never both');
select throws_ok($$insert into public.documents (title, kind, url)
  values ('Bad link', 'link', 'javascript:alert(1)')$$, '23514', null, 'only http and https links are saved');
select tests.act_as_owner();
select ok(tests.can_as('senator', $$insert into public.documents (title, kind, url)
  values ('A link', 'link', 'https://example.edu/doc')$$), 'a pasted link is saved');

-- Once attached, only Leadership replaces or deletes the file --------------------------------

-- Storage refuses SQL deletes unless this is set; the Storage API deletes the same way, under RLS.
select set_config('storage.allow_delete_query', 'true', true);

select ok(not tests.can_as('other', format($$delete from storage.objects where name = '%s/proposal.pdf'$$, tests.id('doc_file'))),
  'the uploader cannot delete the file once it is attached');
select ok(tests.can_as('leadership', format($$delete from storage.objects where name = '%s/proposal.pdf'$$, tests.id('doc_file'))),
  '...Leadership can');
select ok(tests.can_as('other', $$update public.documents set is_archived = true where id = tests.id('doc_file')$$),
  'the uploader archives a document instead');

-- Decisions -------------------------------------------------------------------------------------

select ok(tests.can_as('executive', $$insert into public.decisions (title, decided_by) values ('Fund the shuttle', 'Senate vote, 18-3')$$),
  'a member who logs records records a decision');
select ok(not tests.can_as('viewer', $$insert into public.decisions (title, decided_by) values ('No', 'Nobody')$$),
  'a Viewer cannot');
select tests.act_as('executive');
select throws_ok($$insert into public.decisions (title, decided_by) values ('  ', 'Senate')$$, '23514', null,
  'a decision needs a title');
select tests.act_as_owner();
select ok(tests.can_as('viewer', $$select 1 from public.decisions where id = tests.id('dec_other')$$)
      and not tests.can_as('nopos', $$select 1 from public.decisions where id = tests.id('dec_other')$$),
  'decisions are readable by everyone who reads records, and nobody else');
select ok(not tests.can_as('senator', $$update public.decisions set title = 'Rewritten' where id = tests.id('dec_other')$$),
  'only the author or Leadership edits a decision');
select ok(tests.can_as('leadership', $$update public.decisions set title = 'Rewritten' where id = tests.id('dec_other')$$),
  '...Leadership can');
select ok(tests.can_as('senator', format($$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('decision', '%s', 'initiative', '%s')$$, tests.id('dec_other'), tests.id('ini_aa'))),
  'a decision links to an initiative from either side');

select * from finish();
rollback;
