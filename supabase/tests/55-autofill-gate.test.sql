-- Task 9.1: the autofill gate is for people who can log records and shows only the switch,
-- limit and this month's count.
begin;
\ir fixtures/rls.psql
select plan(6);

select throws_ok($$select tests.run_as('viewer', 'select * from public.autofill_gate()')$$, '42501', null,
  'a Viewer cannot read the gate');
select throws_ok($$select tests.run_as('anon', 'select * from public.autofill_gate()')$$, null, null,
  'anonymous callers cannot read the gate');

select tests.act_as_owner();
update public.settings set autofill_enabled = true, autofill_monthly_limit = 5 where id;
delete from public.autofill_calls;
insert into public.autofill_calls (member_id, model, succeeded) values
  (tests.id('member:senator'), 'claude-haiku-5-5', true),
  (tests.id('member:other'), 'claude-haiku-5-5', false);
insert into public.autofill_calls (member_id, model, succeeded, created_at) values
  (tests.id('member:senator'), 'claude-haiku-5-5', true, now() - interval '70 days');

select is(tests.count_as('senator', 'select count(*) from public.autofill_gate() where enabled and monthly_limit = 5'), 1::bigint,
  'a Senator sees the switch and the limit');
select is(tests.count_as('senator', 'select calls from public.autofill_gate()'), 2::bigint,
  'and this month''s calls from everyone, not last quarter''s');

-- A logger records a call under their own name (member_id fills itself in).
select lives_ok($$select tests.run_as('senator', 'insert into public.autofill_calls (model, succeeded, input_tokens, output_tokens) values (''claude-haiku-5-5'', true, 10, 5)')$$,
  'a logger records their own call');
select is((select count(*) from public.autofill_calls where member_id = tests.id('member:senator') and input_tokens = 10), 1::bigint,
  'attributed to them');

select * from finish();
rollback;
