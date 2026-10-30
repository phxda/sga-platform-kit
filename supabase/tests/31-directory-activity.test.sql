-- Task 3.3: "last interaction date updates automatically when a communication is logged".
-- contact_activity and department_activity are views over communications and record links,
-- so there is nothing to refresh: the date is current the moment a communication exists.
begin;
\ir fixtures/rls.psql
select plan(14);

insert into public.departments (name, created_by) values ('Activity Office', tests.id('member:other'))
  returning id as dep_id \gset
insert into public.contacts (full_name, department_id, created_by)
  values ('Ada Activity', :'dep_id', tests.id('member:other')) returning id as con_id \gset
insert into public.contacts (full_name, created_by)
  values ('Linked Lee', tests.id('member:other')) returning id as lee_id \gset

select is((select last_interaction_at from public.contact_activity where contact_id = :'con_id'), null,
  'a contact with no communications has no last interaction');
select is((select communication_count from public.contact_activity where contact_id = :'con_id'), 0::bigint,
  'and a count of zero');
select is((select last_interaction_at from public.department_activity where department_id = :'dep_id'), null,
  'same for its department');

insert into public.communications (responsible_member_id, created_by, contact_id, channel_id, subject, summary,
                                   status_id, occurred_at)
values (tests.id('member:other'), tests.id('member:other'), :'con_id', tests.id('channel:email'),
        'First', 'Summary', tests.id('comm_status:awaiting'), '2026-03-01 15:00+00')
returning id as com1 \gset

select is((select last_interaction_at from public.contact_activity where contact_id = :'con_id'),
  '2026-03-01 15:00+00'::timestamptz, 'logging a communication sets the contact''s last interaction');
select is((select communication_count from public.contact_activity where contact_id = :'con_id'), 1::bigint,
  'and counts it');
select is((select last_interaction_at from public.department_activity where department_id = :'dep_id'),
  '2026-03-01 15:00+00'::timestamptz, 'the department follows through the contact''s department default');

insert into public.communications (responsible_member_id, created_by, contact_id, channel_id, subject, summary,
                                   status_id, occurred_at)
values (tests.id('member:other'), tests.id('member:other'), :'con_id', tests.id('channel:email'),
        'Later', 'Summary', tests.id('comm_status:awaiting'), '2026-05-10 12:00+00');
select is((select last_interaction_at from public.contact_activity where contact_id = :'con_id'),
  '2026-05-10 12:00+00'::timestamptz, 'a later communication moves the date forward');

insert into public.communications (responsible_member_id, created_by, contact_id, channel_id, subject, summary,
                                   status_id, occurred_at)
values (tests.id('member:other'), tests.id('member:other'), :'con_id', tests.id('channel:email'),
        'Backfilled', 'Summary', tests.id('comm_status:awaiting'), '2026-01-01 12:00+00');
select is((select last_interaction_at from public.contact_activity where contact_id = :'con_id'),
  '2026-05-10 12:00+00'::timestamptz, 'a backfilled older communication does not move it back');
select is((select communication_count from public.contact_activity where contact_id = :'con_id'), 3::bigint,
  'but it is counted');

-- A contact linked to a communication (a further individual) also counts.
insert into public.record_links (a_type, a_id, b_type, b_id)
values ('communication', :'com1', 'contact', :'lee_id');
select is((select last_interaction_at from public.contact_activity where contact_id = :'lee_id'),
  '2026-03-01 15:00+00'::timestamptz, 'a contact linked to a communication takes its date');

select is((select last_interaction_at from public.department_activity where department_id = :'dep_id')::date, '2026-05-10'::date,
  'the department''s date is the latest of its communications');
select tests.act_as('viewer');
select is((select count(*) from public.contact_activity where contact_id = :'con_id'), 1::bigint,
  'a Viewer can read activity');
select is((select communication_count from public.contact_activity where contact_id = :'con_id'), 3::bigint,
  'with the full count');
select tests.act_as_owner();
select is((select count(*) from public.contact_activity), (select count(*) from public.contacts),
  'there is one activity row per contact');

select * from finish();
rollback;
