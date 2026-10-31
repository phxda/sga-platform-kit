-- Task 3.13: public.related_suggestions, the "Possibly related" list in the log form.
begin;
\ir fixtures/rls.psql
select plan(14);

-- Two initiatives about dining, one of them finished; an unrelated open initiative linked to
-- the fixture department; and a finished one linked to it too.
update public.initiatives set title = 'Dining hall hours review', description = 'Longer weekend hours at the dining halls.'
  where id = tests.id('ini_aa');
update public.initiatives set title = 'Zebra crossing paint', description = 'Repaint the crosswalks.'
  where id = tests.id('ini_ss');
update public.initiatives set title = 'Quad lighting audit', description = 'Walk the quad at night.'
  where id = tests.id('ini_other');
insert into public.record_links (a_type, a_id, b_type, b_id)
values ('initiative', tests.id('ini_ss'), 'department', tests.id('dep_1')),
       ('initiative', tests.id('ini_other'), 'contact', tests.id('con_1'));
update public.communications set subject = 'Dining hours over the weekend', summary = 'Asked the dining office about hours.'
  where id = tests.id('com_own:senator');

select tests.act_as('viewer');
create temp table sim on commit drop as
select public.related_suggestions('Dining hours', '', null, null) as r;
create temp table linked on commit drop as
select public.related_suggestions('', '', tests.id('con_1'), null) as r;
create temp table via_dept on commit drop as
select public.related_suggestions('', '', null, tests.id('dep_1')) as r;
create temp table quiet on commit drop as
select public.related_suggestions('', '', null, null) as r;
select tests.act_as_owner();

select ok(exists (select 1 from sim, jsonb_array_elements(r -> 'initiatives') i
  where i ->> 'id' = tests.id('ini_aa')::text and i ->> 'reason' = 'similar'),
  'an initiative whose title matches the subject is suggested as similar');
select ok(not exists (select 1 from sim, jsonb_array_elements(r -> 'initiatives') i
  where i ->> 'id' = tests.id('ini_ss')::text),
  '...an unrelated initiative is not');
select ok(exists (select 1 from sim, jsonb_array_elements(r -> 'communications') c
  where c ->> 'id' = tests.id('com_own:senator')::text),
  'an earlier communication with a similar subject is suggested');
select is((select i -> 'statusKind' #>> '{}' from sim, jsonb_array_elements(r -> 'initiatives') i limit 1),
  'proposed', '...with its status kind for the badge');
select ok(exists (select 1 from linked, jsonb_array_elements(r -> 'initiatives') i
  where i ->> 'id' = tests.id('ini_other')::text and i ->> 'reason' = 'linked'),
  'an open initiative linked to the chosen contact is suggested without any text');
select ok(exists (select 1 from via_dept, jsonb_array_elements(r -> 'initiatives') i
  where i ->> 'id' = tests.id('ini_ss')::text and i ->> 'reason' = 'linked'),
  'an open initiative linked to the chosen department is suggested');
select ok(exists (select 1 from linked, jsonb_array_elements(r -> 'initiatives') i
  where i ->> 'id' = tests.id('ini_ss')::text),
  '...and a contact''s department counts as well');

-- A finished initiative linked to the department is not suggested for being linked.
update public.initiatives set status_id = tests.id('status:done'), outcome_id = tests.id('outcome:success'),
  outcome_explanation = 'Done.' where id = tests.id('ini_ss');
create temp table closed_dep on commit drop as
select public.related_suggestions('', '', null, tests.id('dep_1')) as r;
select ok(not exists (select 1 from closed_dep, jsonb_array_elements(r -> 'initiatives') i
  where i ->> 'id' = tests.id('ini_ss')::text),
  'a finished initiative is not suggested just for being linked');

select is(quiet.r, '{"initiatives": [], "communications": []}'::jsonb, 'no text, contact or department gives nothing')
  from quiet;
select ok((select jsonb_array_length(r -> 'initiatives') <= 4 and jsonb_array_length(r -> 'communications') <= 4 from sim),
  'each list is capped at four');

select ok(not has_function_privilege('anon', 'public.related_suggestions(text, text, uuid, uuid)', 'execute'),
  'anon cannot call it');
select ok(has_function_privilege('authenticated', 'public.related_suggestions(text, text, uuid, uuid)', 'execute'),
  'signed-in members can');
select is((select prosecdef from pg_proc where proname = 'related_suggestions'), false,
  'it is security invoker, so row security applies');

select ok(not has_function_privilege('anon', 'public.related_suggestions(text, text, uuid, uuid)', 'execute'),
  'anon cannot call it');

select * from finish();
rollback;
