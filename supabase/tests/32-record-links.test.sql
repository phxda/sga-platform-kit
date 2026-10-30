-- Task 3.4: a link between any two records shows on both and is removed from both.
-- One row is stored in canonical order whichever side creates it; record_links_both reads it
-- from either end, which is what both detail pages query.
begin;
\ir fixtures/rls.psql
select plan(20);

-- True when record_links_both shows the link from both ends, exactly once each.
create function tests.linked_both(p_t1 public.record_type, p_i1 uuid, p_t2 public.record_type, p_i2 uuid)
returns boolean language sql as $$
  select (select count(*) from public.record_links_both
          where record_type = p_t1 and record_id = p_i1 and linked_type = p_t2 and linked_id = p_i2) = 1
     and (select count(*) from public.record_links_both
          where record_type = p_t2 and record_id = p_i2 and linked_type = p_t1 and linked_id = p_i1) = 1;
$$;

-- Linking from the later type to the earlier one (the non-canonical direction) still stores one row.
select lives_ok($q$select tests.run_as('other', $$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('department', tests.id('dep_1'), 'contact', tests.id('con_1'))$$)$q$,
  'a department links to a contact from the department page');
select ok(tests.linked_both('department', tests.id('dep_1'), 'contact', tests.id('con_1')),
  'and the link shows on both the department and the contact');
select is((select a_type::text || '>' || b_type::text from public.record_links
           where a_id = tests.id('con_1') and b_id = tests.id('dep_1')),
  'contact>department', 'stored once, in canonical order');
select throws_ok($$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('contact', tests.id('con_1'), 'department', tests.id('dep_1'))$$, '23505',
  null, 'linking again from the other side is a duplicate, not a second link');

select lives_ok($q$select tests.run_as('other', $$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('contact', tests.id('con_1'), 'initiative', tests.id('ini_other'))$$)$q$,
  'a contact links to an initiative');
select ok(tests.linked_both('contact', tests.id('con_1'), 'initiative', tests.id('ini_other')),
  'shown on both');
select lives_ok($q$select tests.run_as('other', $$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('department', tests.id('dep_1'), 'communication', tests.id('com_other'))$$)$q$,
  'a department links to a communication');
select ok(tests.linked_both('department', tests.id('dep_1'), 'communication', tests.id('com_other')),
  'shown on both');
select lives_ok($q$select tests.run_as('other', $$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('decision', tests.id('dec_other'), 'initiative', tests.id('ini_other'))$$)$q$,
  'a decision links to an initiative');
select ok(tests.linked_both('decision', tests.id('dec_other'), 'initiative', tests.id('ini_other')),
  'shown on both');
select lives_ok($q$select tests.run_as('other', $$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('document', tests.id('doc_other'), 'contact', tests.id('con_1'))$$)$q$,
  'a document links to a contact');
select ok(tests.linked_both('document', tests.id('doc_other'), 'contact', tests.id('con_1')),
  'shown on both');

-- Removal from either side removes it from both.
select lives_ok($q$select tests.run_as('other', $$delete from public.record_links
  where a_type = 'contact' and a_id = tests.id('con_1') and b_type = 'department' and b_id = tests.id('dep_1')$$)$q$,
  'the link is removed from the contact side');
select is((select count(*) from public.record_links_both
           where (record_id = tests.id('dep_1') and linked_id = tests.id('con_1'))
              or (record_id = tests.id('con_1') and linked_id = tests.id('dep_1'))), 0::bigint,
  'and it is gone from the department too');
select lives_ok($q$select tests.run_as('other', $$delete from public.record_links
  where a_id = tests.id('ini_other') and b_id = tests.id('dec_other')$$)$q$,
  'removing from the other side works the same');
select is((select count(*) from public.record_links_both
           where record_id = tests.id('dec_other') and linked_id = tests.id('ini_other')), 0::bigint,
  'gone from both ends');

-- Guards.
select throws_ok($$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('contact', tests.id('con_1'), 'contact', tests.id('con_1'))$$, 'SG006', null,
  'a record cannot be linked to itself');
select throws_ok($$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('contact', tests.id('con_1'), 'department', gen_random_uuid())$$, 'SG006', null,
  'nor to a record that does not exist');
select ok(not tests.can_as('viewer', $$insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('department', tests.id('dep_1'), 'initiative', tests.id('ini_other'))$$),
  'a Viewer cannot create links');
select ok(tests.count_as('viewer', $$select count(*) from public.record_links_both where record_id = tests.id('con_1')$$) > 0,
  'but a Viewer sees the links on a record');

select * from finish();
rollback;
