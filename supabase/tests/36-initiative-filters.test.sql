-- Task 3.8: public.default_period, private.parse_filters and public.filter_initiatives, the
-- shared filter contract (ARCHITECTURE.md 7) applied to initiative lists, with the scopes
-- of the Initiatives views.
begin;
\ir fixtures/rls.psql
select plan(30);

-- Terms are not part of the emptied catalog; the default period depends on them.
delete from public.terms;

create function tests.found(p_key text, p_filters jsonb default '{}', p_scope text default 'all',
                            p_custom jsonb default '{}')
returns boolean
language sql stable
as $$
  select exists (select 1 from public.filter_initiatives(p_filters, p_scope, p_custom) f
    where f.id = tests.id(p_key))
$$;
create function tests.found_count(p_filters jsonb default '{}', p_scope text default 'all',
                                  p_custom jsonb default '{}')
returns bigint
language sql stable
as $$
  select count(*) from public.filter_initiatives(p_filters, p_scope, p_custom)
$$;
grant execute on function tests.found(text, jsonb, text, jsonb), tests.found_count(jsonb, text, jsonb)
  to authenticated;

-- Default period ---------------------------------------------------------------------------

select is((select period_from from public.default_period()), private.app_today() - 120,
  'with no terms the default period is the last 120 days');
insert into public.terms (name, starts_on, ends_on)
values ('Past term', current_date - 400, current_date - 300);
select is((select period_to from public.default_period()), current_date - 300,
  'with no term containing today it is the most recently ended term');
insert into public.terms (name, starts_on, ends_on)
values ('Current term', current_date - 60, current_date + 60);
select is((select period_from from public.default_period()), current_date - 60,
  'it is the term containing today when there is one');
select is((private.parse_filters('{"from": "2026-01-01"}')).period_to, current_date + 60,
  'a missing end of the range takes the default');
select is((private.parse_filters('{"status": ["not-an-id"], "member": 7}')).status, '{}'::uuid[],
  'junk in a list counts as no constraint');

-- The date range -----------------------------------------------------------------------------

select tests.act_as('viewer');
select is(tests.found_count(), 13::bigint, 'every open initiative is in the period by default');
select tests.act_as_owner();

update public.initiatives set status_id = tests.id('status:done'), outcome_id = tests.id('outcome:success'),
  outcome_explanation = 'Done.' where id = tests.id('ini_other');
update public.initiatives set closed_at = now() - interval '200 days' where id = tests.id('ini_other');
select tests.act_as('viewer');
select ok(not tests.found('ini_other'), 'closed before the period starts: left out');
select ok(tests.found('ini_other', '{"from": "2000-01-01"}'), '...and back in once the range reaches it');
select tests.act_as_owner();
update public.initiatives set created_at = now() + interval '30 days' where id = tests.id('ini_aa');
select tests.act_as('viewer');
select ok(not tests.found('ini_aa', jsonb_build_object('to', current_date::text)),
  'created after the range ends: left out');
select tests.act_as_owner();
update public.initiatives set created_at = now() where id = tests.id('ini_aa');

-- Status, outcome, committee, member ----------------------------------------------------------

select tests.act_as('viewer');
select is(tests.found_count(jsonb_build_object('status', jsonb_build_array(tests.id('status:done')),
  'from', '2000-01-01')), 1::bigint, 'the status filter keeps the matching status');
select ok(tests.found('ini_other', jsonb_build_object('outcome', jsonb_build_array(tests.id('outcome:success')),
  'from', '2000-01-01')), 'the outcome filter keeps the matching outcome');
select ok(tests.found('ini_aa', jsonb_build_object('committee', jsonb_build_array(tests.id('committee:aa')))),
  'committee: an initiative whose category belongs to it');
select ok(tests.found('ini_ss', jsonb_build_object('committee', jsonb_build_array(tests.id('committee:ss')))),
  '...and one a committee leads');
select ok(not tests.found('ini_other', jsonb_build_object('committee', jsonb_build_array(tests.id('committee:ss'))),
  'all', '{}'), '...but not one with neither');
select ok(tests.found('ini_own:senator', jsonb_build_object('member', jsonb_build_array(tests.id('member:senator')))),
  'member: the originator');
select ok(tests.found('ini_led:senator', jsonb_build_object('member', jsonb_build_array(tests.id('member:senator')))),
  '...and a lead');
select ok(not tests.found('ini_own:viewer', jsonb_build_object('member', jsonb_build_array(tests.id('member:senator')))),
  '...but not an unrelated initiative');
select tests.act_as_owner();

-- Department and stakeholder: through links ---------------------------------------------------

insert into public.record_links (a_type, a_id, b_type, b_id)
values ('initiative', tests.id('ini_aa'), 'department', tests.id('dep_1')),
       ('initiative', tests.id('ini_own:senator'), 'contact', tests.id('con_1')),
       ('communication', tests.id('com_other'), 'initiative', tests.id('ini_ss'));
select tests.act_as('viewer');
select ok(tests.found('ini_aa', jsonb_build_object('department', jsonb_build_array(tests.id('dep_1')))),
  'department: linked to it');
select ok(tests.found('ini_own:senator', jsonb_build_object('department', jsonb_build_array(tests.id('dep_1')))),
  '...or to a contact in it');
select ok(tests.found('ini_ss', jsonb_build_object('department', jsonb_build_array(tests.id('dep_1')))),
  '...or to a communication whose department it is');
select ok(tests.found('ini_ss', jsonb_build_object('contact', jsonb_build_array(tests.id('con_1')))),
  'stakeholder: a communication whose contact it is');
select ok(not tests.found('ini_aa', jsonb_build_object('contact', jsonb_build_array(tests.id('con_1')))),
  '...and a department link alone is not a contact link');
select is(tests.found_count('{}', 'all', '{"nokey": {"op": "any", "values": ["x"]}}'), 0::bigint,
  'custom field filters narrow the list with the same matcher as everywhere else');
select tests.act_as_owner();

-- Scopes -------------------------------------------------------------------------------------

select is(tests.count_as('senator', 'select tests.found_count(''{}'', ''led'')'), 2::bigint,
  'led: the initiatives the caller is a member lead of');
select is(tests.count_as('lead_ss', 'select tests.found_count(''{}'', ''involving'')'), 1::bigint,
  'involving: an initiative led by a committee the caller is affiliated with');
insert into public.tasks (title, owner_id, due_date, initiative_id)
values ('A task on ini_aa', tests.id('member:viewer'), current_date + 3, tests.id('ini_aa'));
select is(tests.count_as('viewer', format('select count(*) from public.filter_initiatives(%L, ''involving'') f where f.id = %L',
  '{}', tests.id('ini_aa'))), 1::bigint, 'involving: an initiative the caller owns a task on');
select is(tests.count_as('committee_lead', 'select tests.found_count(''{}'', ''committee'')'), 1::bigint,
  'committee: initiatives of the committee the caller leads');
select is(tests.count_as('senator', 'select tests.found_count(''{}'', ''committee'')'), 0::bigint,
  '...and nothing for someone who leads no committee');
select throws_ok($$select tests.found_count('{}', 'everything')$$, '22023', null, 'an unknown scope is refused');
select ok(not has_function_privilege('anon', 'public.filter_initiatives(jsonb, text, jsonb)', 'execute'),
  'anon cannot call it');

select * from finish();
rollback;
