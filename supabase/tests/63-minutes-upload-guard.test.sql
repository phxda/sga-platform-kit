-- Task 12.R: processing minutes only ever touches a fresh upload of the caller's own.
-- public.is_fresh_own_upload gates reading the file, sending it to the AI service and
-- removing it after a failure.
begin;
\ir fixtures/rls.psql
select plan(8);

do $fixture$
begin
  perform tests.put('fresh_id', gen_random_uuid());
  perform tests.put('foreign_id', gen_random_uuid());
  -- The senator's own unregistered upload, and someone else's unregistered upload.
  insert into storage.objects (bucket_id, name, owner_id) values
    ('documents', tests.id('fresh_id') || '/minutes.pdf', tests.id('user:senator')::text),
    ('documents', tests.id('foreign_id') || '/minutes.pdf', tests.id('user:other')::text),
    ('documents', tests.id('doc_other') || '/agenda.pdf', tests.id('user:other')::text),
    ('documents', tests.id('doc_private') || '/draft.pdf', tests.id('user:other')::text);
end
$fixture$;

select ok(tests.can_as('senator', format($$select 1 where public.is_fresh_own_upload(%L, 'minutes.pdf')$$, tests.id('fresh_id'))),
  'the uploader''s own unregistered file qualifies');
select ok(not tests.can_as('senator', format($$select 1 where public.is_fresh_own_upload(%L, 'other-name.pdf')$$, tests.id('fresh_id'))),
  'a file name that was never uploaded does not');
select ok(not tests.can_as('senator', format($$select 1 where public.is_fresh_own_upload(%L, 'minutes.pdf')$$, tests.id('foreign_id'))),
  'someone else''s unregistered upload does not');
select ok(not tests.can_as('leadership', format($$select 1 where public.is_fresh_own_upload(%L, 'minutes.pdf')$$, tests.id('foreign_id'))),
  'Leadership is not the owner of it either');
select ok(not tests.can_as('leadership', format($$select 1 where public.is_fresh_own_upload(%L, 'agenda.pdf')$$, tests.id('doc_other'))),
  'an existing document''s file never qualifies, even for Leadership');
select ok(not tests.can_as('other', format($$select 1 where public.is_fresh_own_upload(%L, 'agenda.pdf')$$, tests.id('doc_other'))),
  'nor for the member who uploaded that document');

-- Once a documents row claims the id, the same upload stops qualifying.
do $fixture$
begin
  perform tests.act_as('senator');
  insert into public.documents (id, title, kind, storage_path, mime_type, size_bytes)
  values (tests.id('fresh_id'), 'Claimed', 'file', tests.id('fresh_id')::text || '/minutes.pdf', 'application/pdf', 1);
  perform tests.act_as_owner();
end
$fixture$;
select ok(not tests.can_as('senator', format($$select 1 where public.is_fresh_own_upload(%L, 'minutes.pdf')$$, tests.id('fresh_id'))),
  'a file whose document now exists no longer qualifies');

select throws_ok($$select tests.run_as('anon', $q$select public.is_fresh_own_upload(gen_random_uuid(), 'x.pdf')$q$)$$, '42501', null,
  'anonymous callers cannot call it');

select * from finish();
rollback;
