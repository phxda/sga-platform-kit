-- Task 1.2: readable refs are generated, unique, immutable and never reused.
begin;
\ir fixtures/empty-catalog.psql
select plan(9);

insert into public.categories (label) values ('Test Category');
insert into public.initiative_statuses (label, kind) values ('T Planned', 'planned');
insert into public.members (email) values ('refs@example.com');

create temp table fx as
select (select id from public.members where email = 'refs@example.com') as member_id,
       (select id from public.categories where label = 'Test Category') as category_id,
       (select id from public.initiative_statuses where label = 'T Planned') as status_id;

insert into public.initiatives (title, description, originating_member_id, category_id, status_id, target_date)
select 'First', 'd', member_id, category_id, status_id, current_date + 30 from fx;
insert into public.initiatives (title, description, originating_member_id, category_id, status_id, target_date, ref)
select 'Second', 'd', member_id, category_id, status_id, current_date + 30, 'INI-9999' from fx;

select matches((select ref from public.initiatives where title = 'First'), '^INI-\d{4,}$',
  'initiative ref has the INI-0000 shape');
select isnt((select ref from public.initiatives where title = 'Second'), 'INI-9999',
  'a client-supplied ref is ignored');
select is((select count(distinct ref)::int from public.initiatives), 2, 'refs are unique');
select cmp_ok((select ref from public.initiatives where title = 'Second'), '>',
  (select ref from public.initiatives where title = 'First'), 'the sequence advances');

select is(private.format_ref('INI', 42), 'INI-0042', 'format_ref pads to four digits');
select is(private.format_ref('INI', 12345), 'INI-12345', 'format_ref never truncates');

select throws_ok(
  $$update public.initiatives set ref = 'INI-8888' where title = 'First'$$,
  'SG007', null, 'changing a ref raises SG007');

-- Every ref type gets its prefix.
insert into public.decisions (title, decided_by) values ('A decision', 'Senate vote');
insert into public.departments (name) values ('A department');
select matches((select ref from public.decisions limit 1), '^DEC-\d{4,}$', 'decision ref');
select matches((select ref from public.departments limit 1), '^DEP-\d{4,}$', 'department ref');

select * from finish();
rollback;
