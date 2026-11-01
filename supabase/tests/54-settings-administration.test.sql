-- Task 8.1: the Settings helpers are Leadership-only and do what the screens rely on.
begin;
\ir fixtures/rls.psql
select plan(13);

-- Usage counts: the fixture's initiatives are in Proposed or another status.
select ok((select count(*) from tests.run_as('leadership', 'select * from public.config_list_usage(''initiative_statuses'')')) is not null, 'usage runs');
select throws_ok($$select tests.run_as('senator', 'select * from public.config_list_usage(''outcomes'')')$$, '42501', null,
  'a Senator cannot read usage');
select throws_ok($$select tests.run_as('committee_lead', 'select * from public.config_list_usage(''outcomes'')')$$, '42501', null,
  'a Committee Lead cannot read usage');
select throws_ok($$select tests.run_as('executive', 'select public.reassign_config_entry(''outcomes'', gen_random_uuid(), gen_random_uuid())')$$,
  '42501', null, 'an Executive cannot reassign');
select throws_ok($$select tests.run_as('viewer', 'select * from public.autofill_usage_this_month()')$$, '42501', null,
  'a Viewer cannot read autofill usage');
select throws_ok($$select tests.run_as('leadership', 'select * from public.config_list_usage(''members'')')$$, '22023', null,
  'an unknown list is refused');

-- Reassigning moves records and leaves the old entry free to delete.
select tests.act_as_owner();
select is((select count(*) from public.initiatives where status_id = tests.id('status:proposed'))::int > 0, true,
  'the fixture has initiatives in Proposed');

select throws_ok(
  format('select tests.run_as(%L, %L)', 'leadership',
    format('select public.reassign_config_entry(''initiative_statuses'', %L, %L)',
      tests.id('status:proposed'), tests.id('status:proposed'))),
  '22023', null, 'moving to the same entry is refused');

update public.initiative_statuses set is_archived = true where id = tests.id('status:active');
select throws_ok(
  format('select tests.run_as(%L, %L)', 'leadership',
    format('select public.reassign_config_entry(''initiative_statuses'', %L, %L)',
      tests.id('status:proposed'), tests.id('status:active'))),
  '22023', null, 'moving to an archived entry is refused');
update public.initiative_statuses set is_archived = false where id = tests.id('status:active');

create temp table before_count as
  select count(*)::int as n from public.initiatives where status_id = tests.id('status:proposed');
grant all on before_count to authenticated;

select is(
  tests.count_as('leadership', format('select public.reassign_config_entry(''initiative_statuses'', %L, %L)::bigint',
    tests.id('status:proposed'), tests.id('status:active'))),
  (select n::bigint from before_count),
  'reassigning reports the rows it moved');

select is((select count(*) from public.initiatives where status_id = tests.id('status:proposed')), 0::bigint,
  'no initiative is left on the old status');
select is(
  tests.count_as('leadership', format('select count(*) from public.config_list_usage(''initiative_statuses'') where id = %L', tests.id('status:proposed'))),
  0::bigint, 'the old status is absent from usage');
select ok(tests.count_as('leadership', 'select calls from public.autofill_usage_this_month()') >= 0,
  'Leadership reads the month''s autofill usage');

select * from finish();
rollback;
