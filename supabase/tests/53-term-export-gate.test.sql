-- Task 7.3: only Leadership passes the end-of-term export gate; everyone else gets 42501.
begin;
\ir fixtures/rls.psql
select plan(8);

select lives_ok($$select tests.run_as('leadership', 'select public.term_export_gate()')$$,
  'Leadership passes the gate');
select throws_ok($$select tests.run_as('viewer', 'select public.term_export_gate()')$$, '42501', null,
  'a Viewer is refused');
select throws_ok($$select tests.run_as('executive', 'select public.term_export_gate()')$$, '42501', null,
  'an Executive is refused');
select throws_ok($$select tests.run_as('senator', 'select public.term_export_gate()')$$, '42501', null,
  'a Senator is refused');
select throws_ok($$select tests.run_as('committee_lead', 'select public.term_export_gate()')$$, '42501', null,
  'a Committee Lead is refused');

select is(has_function_privilege('anon', 'public.term_export_gate()', 'execute'), false,
  'anon cannot call the gate');
select is(has_function_privilege('authenticated', 'public.term_export_gate()', 'execute'), true,
  'members can call the gate');
select is((select prosrc ilike '%notebook%' from pg_proc where proname = 'term_export_gate'), false,
  'the gate never touches the notebook');

select * from finish();
rollback;
