-- Task 10.1: the own Senator report needs the own_senator_report capability (Senator tier and
-- up); a Viewer or Executive is refused even for their own member id.
begin;
\ir fixtures/rls.psql
select plan(6);

select ok(not tests.can_as('viewer', $$select * from public.senator_report_metrics(tests.id('member:viewer'))$$),
  'a Viewer cannot generate their own report');
select ok(not tests.can_as('executive', $$select * from public.senator_report_metrics(tests.id('member:executive'))$$),
  'nor can an Executive');
select ok(tests.can_as('senator', $$select * from public.senator_report_metrics(tests.id('member:senator'))$$),
  'a Senator can');
select ok(tests.can_as('committee_lead', $$select * from public.senator_report_metrics(tests.id('member:committee_lead'))$$),
  'a Committee Lead can');
select ok(tests.can_as('leadership', $$select * from public.senator_report_metrics(tests.id('member:viewer'))$$),
  'Leadership can generate anyone''s');
select throws_ok(
  $$select tests.run_as('viewer', $q$select * from public.senator_report_metrics(tests.id('member:viewer'))$q$)$$,
  '42501', null, 'the refusal is an error, not an empty report');

select * from finish();
rollback;
