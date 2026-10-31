-- Task 6.4: who may generate a committee report (D4). Leadership for any committee, a
-- Committee Lead (Chair or Vice Chair) for their own; nobody else. The function itself
-- refuses, so no route or Server Action can hand the numbers to someone who may not have them.
begin;
\ir fixtures/rls.psql
select plan(13);

-- Control: the numbers exist for the owner role (the refusals below are not vacuous).
select ok(tests.owner_can('leadership', $$select * from private.committee_report_core(tests.id('committee:aa'))$$),
  'control: the report computes');

select ok(tests.can_as('leadership', $$select * from public.committee_report_metrics(tests.id('committee:aa'))$$),
  'Leadership: any committee (Academic Affairs)');
select ok(tests.can_as('leadership', $$select * from public.committee_report_metrics(tests.id('committee:exec'))$$),
  'Leadership: Executive too');
select ok(tests.can_as('committee_lead', $$select * from public.committee_report_metrics(tests.id('committee:aa'))$$),
  'a Chair: their own committee');
select ok(tests.can_as('lead_ss', $$select * from public.committee_report_metrics(tests.id('committee:ss'))$$),
  'a Vice Chair: their own committee');
select ok(not tests.can_as('committee_lead', $$select * from public.committee_report_metrics(tests.id('committee:ss'))$$),
  'a Chair of another committee is refused');
select ok(not tests.can_as('lead_ss', $$select * from public.committee_report_metrics(tests.id('committee:aa'))$$),
  'and so is a Vice Chair of another');
select ok(not tests.can_as('committee_lead', $$select * from public.committee_report_metrics(tests.id('committee:exec'))$$),
  'a Chair is refused Executive');
select ok(not tests.can_as('senator', $$select * from public.committee_report_metrics(tests.id('committee:aa'))$$),
  'a Senator is refused');
select ok(not tests.can_as('executive', $$select * from public.committee_report_metrics(tests.id('committee:aa'))$$),
  'so is Executive');
select ok(not tests.can_as('viewer', $$select * from public.committee_report_metrics(tests.id('committee:aa'))$$),
  'so is a Viewer');
select ok(not tests.can_as('anon', $$select * from public.committee_report_metrics(tests.id('committee:aa'))$$),
  'and an anonymous caller');
select throws_ok(
  $$select tests.run_as('senator', $q$select * from public.committee_report_metrics(tests.id('committee:aa'))$q$)$$,
  '42501', null, 'the refusal is an error, not an empty report');

select * from finish();
rollback;
