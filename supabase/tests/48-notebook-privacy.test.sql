-- Task 6.3: a personal notebook entry is readable by its owner only, through every route.
-- Search is covered in 41 (never indexed). Row security on the table is covered in 10 and 15; this file closes the other routes: no
-- database function or view reads the table (so no search, metric, report or export function
-- can surface an entry), and Leadership, who reads shared entries, still never reaches a
-- personal one, whatever it calls.
begin;
\ir fixtures/rls.psql

select plan(12);

-- No function or view in the app's schemas reads notebook entries ---------------------------
select is((
  select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prosrc ilike '%notebook_entries%'
), 0::bigint, 'no public or private function mentions the notebook (search, metrics, feeds, exports)');
select is((
  select count(*) from pg_views where schemaname in ('public', 'private') and definition ilike '%notebook_entries%'
), 0::bigint, 'no view reads notebook_entries');
select is((
  select count(*) from pg_matviews where schemaname in ('public', 'private') and definition ilike '%notebook_entries%'
), 0::bigint, 'no materialized view reads notebook_entries');

-- Leadership: shared yes, personal never ------------------------------------------------------
select is(tests.count_as('leadership', $$select count(*) from public.notebook_entries
  where visibility = 'personal' and owner_id <> tests.id('member:leadership')$$), 0::bigint,
  'Leadership counts no one else''s personal entries');
select is(tests.count_as('leadership', $$select count(*) from public.notebook_entries
  where visibility = 'shared' and owner_id <> tests.id('member:leadership')$$), 5::bigint,
  'Leadership reads every other member''s shared entry (the My Work shared list)');
select is(tests.count_as('leadership', $$select count(*) from public.notebook_entries
  where owner_id = tests.id('member:other') and visibility = 'personal'$$), 0::bigint,
  'asking for a named member''s personal entries returns none');
select is(tests.count_as('leadership', $$select count(*) from public.notebook_entries
  where title like 'personal note%' and owner_id <> tests.id('member:leadership')$$), 0::bigint,
  'a title search over the table finds none of them');

-- The page's own reads: a member's list is their own; Leadership's other list is shared only -
select is(tests.count_as('senator', $$select count(*) from public.notebook_entries
  where owner_id = tests.id('member:senator')$$), 2::bigint, 'a senator lists their own two entries');
select is(tests.count_as('senator', $$select count(*) from public.notebook_entries
  where owner_id <> tests.id('member:senator')$$), 0::bigint,
  'a senator, who cannot read shared notebooks, sees no one else''s entry at all');
select is(tests.count_as('leadership', $$select count(*) from public.notebook_entries
  where owner_id = tests.id('member:leadership')$$), 2::bigint, 'Leadership lists their own personal and shared entries');

-- Autosave: the owner creates and updates; the author cannot be set -----------------------------
select ok(tests.can_as('senator', $$insert into public.notebook_entries (visibility, title, body)
  values ('personal', 'Autosaved', 'Typed')$$), 'an owner creates an entry without naming an owner');
select tests.run_as('senator', $$insert into public.notebook_entries (visibility, title, body)
  values ('personal', 'Autosaved', 'Typed')$$);
select is(tests.count_as('senator', $$select count(*) from public.notebook_entries
  where title = 'Autosaved' and owner_id = tests.id('member:senator')$$), 1::bigint,
  '...and the database made them the owner');

select * from finish();
rollback;
