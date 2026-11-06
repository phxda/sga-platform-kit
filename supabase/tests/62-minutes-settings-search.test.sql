-- Task 12.3: the minutes switch, the usage split and minutes search.
begin;
\ir fixtures/rls.psql
select plan(14);

do $fixture$
begin
  perform tests.add_member('aa_roster');
  perform tests.assign('aa_roster', 'caucus');
  insert into public.committee_memberships (committee_id, member_id)
    values (tests.id('committee:aa'), tests.id('member:aa_roster'));
end
$fixture$;

insert into public.meeting_minutes (committee_id, meeting_date, title, pasted_text, model, uploaded_by)
  values (tests.id('committee:aa'), current_date, 'Zephyr planning meeting', 'text', 'm', tests.id('member:senator'));
insert into public.minutes_suggestions (minutes_id, kind, title)
  select id, 'task', 'Draft the quokka policy' from public.meeting_minutes;

-- The gate combines both switches ------------------------------------------------------
select tests.act_as_owner();
update public.settings set autofill_enabled = true, minutes_enabled = true where id;
select is(tests.count_as('senator', 'select count(*) from public.minutes_gate() where enabled'), 1::bigint,
  'both switches on: minutes are on');
update public.settings set minutes_enabled = false where id;
select is(tests.count_as('senator', 'select count(*) from public.minutes_gate() where enabled'), 0::bigint,
  'minutes switch off: minutes are off');
select is(tests.count_as('senator', 'select count(*) from public.autofill_gate() where enabled'), 1::bigint,
  'while autofill stays on');
update public.settings set autofill_enabled = false, minutes_enabled = true where id;
select is(tests.count_as('senator', 'select count(*) from public.minutes_gate() where enabled'), 0::bigint,
  'the shared autofill switch off turns minutes off too');
select throws_ok($$select tests.run_as('viewer', 'select * from public.minutes_gate()')$$, '42501', null,
  'a Viewer cannot read the minutes gate');

-- Usage split --------------------------------------------------------------------------
delete from public.autofill_calls;
insert into public.autofill_calls (member_id, model, succeeded, feature) values
  (tests.id('member:senator'), 'm', true, 'autofill'),
  (tests.id('member:senator'), 'm', true, 'minutes'),
  (tests.id('member:senator'), 'm', false, 'minutes');
select is(tests.count_as('leadership', 'select count(*) from public.ai_usage_this_month() where autofill_calls = 1 and minutes_calls = 2'), 1::bigint,
  'Leadership sees autofill and minutes calls separately');
select throws_ok($$select tests.run_as('senator', 'select * from public.ai_usage_this_month()')$$, null, null,
  'others cannot read the usage');

-- Search -------------------------------------------------------------------------------
select is(tests.count_as('senator', $q$select count(*) from public.search_minutes('zephyr')$q$), 1::bigint,
  'the uploader finds their minutes by title');
select is(tests.count_as('aa_roster', $q$select count(*) from public.search_minutes('zephyr')$q$), 1::bigint,
  'a committee member finds them');
select is(tests.count_as('leadership', $q$select count(*) from public.search_minutes('quokka')$q$), 1::bigint,
  'Leadership finds them by a suggestion title');
select is(tests.count_as('other', $q$select count(*) from public.search_minutes('zephyr')$q$), 0::bigint,
  'someone outside the committee finds nothing');
select is(tests.count_as('viewer', $q$select count(*) from public.search_minutes('quokka')$q$), 0::bigint,
  'a Viewer finds nothing');
select is(tests.count_as('other', $q$select count(*) from public.search_minutes('academic')$q$), 0::bigint,
  'nor by committee name');
select throws_ok($$select tests.run_as('anon', $q$select * from public.search_minutes('zephyr')$q$)$$, '42501', null,
  'anonymous callers cannot search');

select * from finish();
rollback;
