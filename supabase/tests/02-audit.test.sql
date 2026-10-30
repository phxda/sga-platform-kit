-- Task 1.2: audit triggers record edits (field, old, new, actor, time) and the outcome rule.
begin;
\ir fixtures/empty-catalog.psql
select plan(10);

insert into public.categories (label) values ('Test Category');
insert into public.initiative_statuses (label, kind) values
  ('T Planned', 'planned'), ('T Done', 'done'), ('T Dropped', 'discontinued');
insert into public.outcomes (label) values ('T Successful');

-- An active member backed by an auth user, so the actor is recorded.
insert into auth.users (id, instance_id, aud, role, email)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'actor@example.com');
insert into public.members (user_id, email, full_name, status, activated_at)
values ('00000000-0000-0000-0000-0000000000a1', 'actor@example.com', 'Alex Actor', 'active', now());
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
-- The audit actor comes from the JWT; the service role is trusted by the abandon guard, so the
-- outcome rule below is what these checks reach.
select set_config('request.jwt.claim.role', 'service_role', true);

insert into public.initiatives (title, description, category_id, status_id, target_date)
select 'Audited', 'd', (select id from public.categories where label = 'Test Category'),
       (select id from public.initiative_statuses where label = 'T Planned'), current_date + 30;

select is((select count(*)::int from public.audit_log
           where entity_type = 'initiative' and action = 'insert'
             and entity_id = (select id from public.initiatives where title = 'Audited')),
  1, 'creating an initiative writes an insert audit row');

update public.initiatives set title = 'Audited v2' where title = 'Audited';

select results_eq(
  $$select field, old_value #>> '{}', new_value #>> '{}', actor_id is not null, occurred_at is not null
    from public.audit_log where action = 'update' and field = 'title'$$,
  $$values ('title'::text, 'Audited'::text, 'Audited v2'::text, true, true)$$,
  'an edit records field, old value, new value, actor and time');

update public.initiatives set status_id = (select id from public.initiative_statuses where label = 'T Planned'),
  notes = 'n' where title = 'Audited v2';
select is((select count(*)::int from public.audit_log where field = 'notes'), 1, 'only changed fields are logged');
select is((select count(*)::int from public.audit_log where field = 'status_id'), 0, 'unchanged fields are not logged');

select is((select actor_id from public.audit_log where field = 'title'),
  (select id from public.members where email = 'actor@example.com'), 'actor is the signed-in member');

-- The outcome rule.
select throws_ok(
  $$update public.initiatives set status_id = (select id from public.initiative_statuses where label = 'T Done')
    where title = 'Audited v2'$$,
  'SG001', null, 'completing without an outcome fails');

select throws_ok(
  $$update public.initiatives set status_id = (select id from public.initiative_statuses where label = 'T Dropped'),
      outcome_id = (select id from public.outcomes where label = 'T Successful')
    where title = 'Audited v2'$$,
  'SG001', null, 'discontinuing with an outcome but no explanation fails');

select throws_ok(
  $$update public.initiatives set status_id = (select id from public.initiative_statuses where label = 'T Dropped'),
      outcome_id = (select id from public.outcomes where label = 'T Successful'),
      outcome_explanation = '   '
    where title = 'Audited v2'$$,
  'SG001', null, 'a blank explanation fails');

select lives_ok(
  $$update public.initiatives set status_id = (select id from public.initiative_statuses where label = 'T Done'),
      outcome_id = (select id from public.outcomes where label = 'T Successful'),
      outcome_explanation = 'Shipped as planned'
    where title = 'Audited v2'$$,
  'completing with outcome and explanation succeeds');

select isnt((select closed_at from public.initiatives where title = 'Audited v2'), null,
  'closed_at is set on completion');

select * from finish();
rollback;
