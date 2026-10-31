-- Task 4.2: public.search, the command palette's one database call.
begin;
\ir fixtures/rls.psql
select plan(50);

-- Run the search as a fixture member and hand the rows back to the (owner) test.
create function tests.found(p_key text, p_query text, p_types text[] default null, p_limit int default 8)
returns table (record_type text, id uuid, ref text, title text, subtitle text, url text, rank real,
               status_kind public.status_kind, is_exact boolean)
language plpgsql
as $$
begin
  perform tests.act_as(p_key);
  return query
    select s.record_type, s.id, s.ref, s.title, s.subtitle, s.url, s.rank, s.status_kind, s.is_exact
    from public.search(p_query, p_types, p_limit) s;
  perform tests.act_as_owner();
end
$$;

-- Extra fixture rows: a department to misspell, archived records, and documents attached to it.
do $extra$
declare
  v_id uuid;
begin
  insert into public.departments (name, kind, created_by)
  values ('Dining Services', 'department', tests.id('member:other')) returning id into v_id;
  perform tests.put('dep_dining', v_id);
  insert into public.departments (name, kind, is_archived, created_by)
  values ('Old Parking Office', 'office', true, tests.id('member:other')) returning id into v_id;
  perform tests.put('dep_parking', v_id);
  insert into public.contacts (full_name, title, department_id, is_archived, created_by)
  values ('Pat Archived', 'Former liaison', tests.id('dep_dining'), true, tests.id('member:other'))
  returning id into v_id;
  perform tests.put('con_archived', v_id);
  insert into public.documents (title, kind, url, uploaded_by, is_archived)
  values ('Archived menu notes', 'link', 'https://example.edu/menu', tests.id('member:other'), true)
  returning id into v_id;
  perform tests.put('doc_archived', v_id);
  insert into public.documents (title, kind, url, uploaded_by)
  values ('Dining menu survey', 'link', 'https://example.edu/survey', tests.id('member:other'))
  returning id into v_id;
  perform tests.put('doc_survey', v_id);
  insert into public.record_links (a_type, a_id, b_type, b_id, created_by)
  values ('department', tests.id('dep_dining'), 'document', tests.id('doc_survey'), tests.id('member:other')),
         ('department', tests.id('dep_dining'), 'document', tests.id('doc_archived'), tests.id('member:other'));
end
$extra$;
update public.committees set is_archived = true where id = tests.id('committee:exec');

-- ---------------------------------------------------------------------------------------
-- Exact record IDs jump to the record
-- ---------------------------------------------------------------------------------------
create temp table ids on commit drop as
select (select ref from public.initiatives where id = tests.id('ini_aa')) as ini,
       (select ref from public.communications where id = tests.id('com_other')) as com,
       (select ref from public.contacts where id = tests.id('con_archived')) as con_arch;
grant select on ids to authenticated;

select is((select f.id from tests.found('viewer', (select ini from ids)) f where f.is_exact),
  tests.id('ini_aa'), 'the exact initiative ID returns that initiative');
select is((select f.rank from tests.found('viewer', (select ini from ids)) f where f.is_exact), 10::real,
  '...ranked above everything');
select is((select f.url from tests.found('viewer', (select ini from ids)) f where f.is_exact),
  '/initiatives/' || (select ini from ids), '...with its page');
select is((select f.id from tests.found('viewer', (select 'ini-' || ltrim(substr(ini, 5), '0') from ids)) f where f.is_exact),
  tests.id('ini_aa'), 'lowercase, unpadded "ini-7" works');
select is((select f.id from tests.found('viewer', (select lower(replace(com, '-', ' ')) from ids)) f where f.is_exact),
  tests.id('com_other'), '"com 0003" with a space works for a communication');
select is((select count(*) from tests.found('viewer', 'ZZZ-0001')), 0::bigint,
  'an unknown prefix is just text and finds nothing');
select is((select count(*) from tests.found('viewer', 'INI-9999') f where f.is_exact), 0::bigint,
  'an ID nobody has finds nothing');
select is((select f.id from tests.found('viewer', (select con_arch from ids)) f where f.is_exact),
  tests.id('con_archived'), 'an archived contact still opens by its exact ID');

-- ---------------------------------------------------------------------------------------
-- Typos still match names
-- ---------------------------------------------------------------------------------------
select ok(exists (select 1 from tests.found('viewer', 'Dinning') f
  where f.record_type = 'department' and f.id = tests.id('dep_dining')),
  '"Dinning" finds Dining Services');
select ok(exists (select 1 from tests.found('viewer', 'dining serv') f where f.id = tests.id('dep_dining')),
  'a prefix finds it');
select is((select f.id from tests.found('viewer', 'Dining Services') f where f.record_type = 'department' limit 1),
  tests.id('dep_dining'), 'the exact name ranks first among departments');
select ok(exists (select 1 from tests.found('viewer', 'Acadmic') f
  where f.record_type = 'committee' and f.title = 'Academic Affairs'),
  'a misspelled committee still matches');
select ok(exists (select 1 from tests.found('viewer', 'Dana Deen') f where f.id = tests.id('con_1')),
  'a misspelled contact still matches');
select ok(exists (select 1 from tests.found('viewer', 'Leadrship') f
  where f.record_type = 'member' and f.id = tests.id('member:leadership')),
  'a misspelled member name still matches');
select is((select count(*) from tests.found('viewer', 'qqqqzzzz')), 0::bigint, 'gibberish finds nothing');
select is((select count(*) from tests.found('viewer', 'a')), 0::bigint, 'one character is too short');
select is((select count(*) from tests.found('viewer', '%%')), 0::bigint, '"%%" matches itself, not everything');
select is((select count(*) from tests.found('viewer', '__')), 0::bigint, '"__" matches itself, not any two characters');

-- ---------------------------------------------------------------------------------------
-- Prose, grouping, limits and type filter
-- ---------------------------------------------------------------------------------------
update public.initiatives set description = 'Extend the library to stay open past midnight during finals.'
  where id = tests.id('ini_aa');
select ok(exists (select 1 from tests.found('viewer', 'midnight finals') f where f.id = tests.id('ini_aa')),
  'words from a description find the initiative');
select ok(exists (select 1 from tests.found('viewer', 'Initiative') f where f.record_type = 'initiative'
  and f.status_kind is not null), 'initiatives come with their status kind for the badge');
select ok((select count(*) from tests.found('viewer', 'Initiative', null, 3) f where f.record_type = 'initiative') <= 3,
  'p_limit caps each type');
select is((select count(distinct f.record_type) from tests.found('viewer', 'Initiative', array['decision']) f), 0::bigint,
  'p_types restricts the types searched');
select ok((select count(*) from tests.found('viewer', 'Decision logged', array['decision']) f
  where f.record_type = 'decision') >= 5, '...and a listed type still returns its rows');

-- ---------------------------------------------------------------------------------------
-- Members and committees: only those who should be listed
-- ---------------------------------------------------------------------------------------
select is((select count(*) from tests.found('leadership', 'Deactivated') f where f.record_type = 'member'), 0::bigint,
  'a deactivated member is not listed (even to Leadership)');
select is((select count(*) from tests.found('leadership', 'Invited') f where f.record_type = 'member'), 0::bigint,
  'a member who has not accepted yet is not listed');
select ok(tests.owner_can('leadership', $$select 1 from public.members where id = tests.id('member:deactivated')$$),
  'control: the deactivated member row is readable, the search leaves it out on purpose');
select ok(exists (select 1 from tests.found('viewer', 'Senator') f
  where f.record_type = 'member' and f.id = tests.id('member:senator')
    and f.url = '/members/' || tests.id('member:senator') and f.subtitle like '%Caucus Senator%'),
  'an active member is listed with a link and their position');
select is((select count(*) from tests.found('viewer', 'Executive') f where f.record_type = 'committee'), 0::bigint,
  'an archived committee is not listed');
select ok(exists (select 1 from tests.found('viewer', 'Student Services') f
  where f.record_type = 'committee' and f.id = tests.id('committee:ss')
    and f.url = '/committees/' || tests.id('committee:ss')), 'an active committee is listed with its page');

-- ---------------------------------------------------------------------------------------
-- Archived directory records and documents
-- ---------------------------------------------------------------------------------------
select is((select count(*) from tests.found('viewer', 'Old Parking')), 0::bigint, 'an archived department is not listed');
select is((select count(*) from tests.found('viewer', 'Pat Archived')), 0::bigint, 'an archived contact is not listed');
select is((select count(*) from tests.found('viewer', 'Archived menu notes')), 0::bigint, 'an archived document is not listed');

-- ---------------------------------------------------------------------------------------
-- Documents follow their record: unattached and private are never listed
-- ---------------------------------------------------------------------------------------
select ok(exists (select 1 from tests.found('viewer', 'agenda') f
  where f.record_type = 'document' and f.id = tests.id('doc_other')
    and f.url = '/initiatives/' || (select ini from ids)),
  'an attached document is listed, linking to the record it is attached to');
select ok(exists (select 1 from tests.found('viewer', 'Dining menu survey') f
  where f.record_type = 'document' and f.id = tests.id('doc_survey') and f.url like '/departments/DEP-%'),
  '...whichever kind of record it is attached to');
select ok(tests.owner_can('viewer', $$select 1 from public.documents where id = tests.id('doc_private')$$),
  'control: the unattached document exists');
select ok(not tests.can_as('viewer', $$select 1 from public.documents where id = tests.id('doc_private')$$),
  'control: the viewer cannot read it');
select is((select count(*) from tests.found('viewer', 'Unattached draft')), 0::bigint,
  'a viewer''s search does not list an unattached private document');
select is((select count(*) from tests.found('senator', 'Unattached draft')), 0::bigint,
  '...nor a senator''s');
select is((select count(*) from tests.found('leadership', 'Unattached draft')), 0::bigint,
  '...nor Leadership''s: it has no record page to open');
select is((select count(*) from tests.found('other', 'Unattached draft')), 0::bigint,
  '...nor its uploader''s');

-- ---------------------------------------------------------------------------------------
-- Notebooks are never searched, for any tier
-- ---------------------------------------------------------------------------------------
select ok(tests.can_as('leadership', $$select 1 from public.notebook_entries where id = tests.id('nb_shared:other')$$),
  'control: Leadership can read another member''s shared notebook entry by table');
select ok(not tests.can_as('leadership', $$select 1 from public.notebook_entries where id = tests.id('nb_personal:other')$$),
  'control: nobody but the owner reads a personal entry by table');
select ok(tests.can_as('senator', $$select 1 from public.notebook_entries where id = tests.id('nb_personal:senator')$$),
  'control: an owner reads their own personal entry by table');

select is((
  select count(*) from unnest(array['viewer', 'executive', 'senator', 'committee_lead', 'leadership', 'other']) as k,
  lateral (select * from tests.found(k, 'personal note')) f
), 0::bigint, 'no tier finds a personal notebook entry by its title');
select is((
  select count(*) from unnest(array['viewer', 'executive', 'senator', 'committee_lead', 'leadership', 'other']) as k,
  lateral (select * from tests.found(k, 'shared note')) f
), 0::bigint, 'no tier, Leadership included, finds a shared notebook entry by its title');
select is((
  select count(*) from unnest(array['viewer', 'executive', 'senator', 'committee_lead', 'leadership', 'other']) as k,
  lateral (select * from tests.found(k, 'Private thoughts')) f
), 0::bigint, 'no tier finds a notebook entry by its body');

-- ---------------------------------------------------------------------------------------
-- Row security and grants
-- ---------------------------------------------------------------------------------------
select is((select count(*) from tests.found('nopos', 'Initiative')), 0::bigint,
  'a member without a position (no view_records) finds no records');
select ok(not has_function_privilege('anon', 'public.search(text, text[], int)', 'execute'), 'anon cannot call it');
select ok(has_function_privilege('authenticated', 'public.search(text, text[], int)', 'execute'), 'signed-in members can');
select is((select prosecdef from pg_proc where proname = 'search' and pronamespace = 'public'::regnamespace), false,
  'it is security invoker, so row security applies');

select * from finish();
rollback;
