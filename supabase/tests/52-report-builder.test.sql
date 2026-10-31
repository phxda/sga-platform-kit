-- Task 7.2: the custom report builder (public.run_report and its compiler, migration 30).
--   1. Only Leadership runs a custom report (the Reports tab, D4): everyone else gets 42501.
--   2. The standard reports of 7.1 rebuilt as definitions give the same numbers and the same
--      records as the metrics layer (Organization portfolio and totals, Senator led and
--      supported, Committee active and completed), for the same filters.
--   3. Hostile definitions are rejected (22023) before anything is read.
--   4. A seeded fuzz: a few hundred generated definitions, half of them mutated into hostile
--      ones, run as a Viewer, a Senator, a Committee Lead and Leadership. Valid ones run and
--      every record they return or count is one the same caller reads through row security;
--      invalid ones are rejected; the compiled statements only name whitelisted relations
--      and never the notebook, the auth schema or the catalogs.
begin;
\ir fixtures/rls.psql
select plan(52);

-- The fixed world (the same as 51-reports) ------------------------------------------------------

-- The fixed world ---------------------------------------------------------------------------
-- The shared fixture's records are cleared; members, positions and the catalog stay.
truncate public.initiatives, public.communications, public.tasks, public.record_links,
  public.reminder_log cascade;
delete from public.terms;
insert into public.terms (name, starts_on, ends_on) values
  ('Spring 2026', '2026-01-20', '2026-05-15'),
  ('Fall 2026', '2026-08-24', '2026-12-18');
update public.settings set overdue_update_days = 14, due_soon_days = 7, time_zone = 'America/New_York';
-- The Academic Affairs chair has held the position all year (affiliation at occurred_at).
update public.member_positions set assigned_at = '2026-01-01T12:00:00Z'
where id = tests.id('assignment:committee_lead');

create function tests.mk_ini(p_key text, p_category text, p_status text, p_created text,
                             p_target text, p_closed text default null, p_last text default null,
                             p_outcome text default null, p_originator text default 'leadership',
                             p_start text default null)
returns uuid
language plpgsql
as $$
declare v_id uuid;
begin
  insert into public.initiatives (title, description, originating_member_id, category_id, status_id,
                                  target_date, start_date, created_at, closed_at, last_update_at,
                                  outcome_id, outcome_explanation)
  values ('Initiative ' || p_key, 'Objectives', tests.id('member:' || p_originator),
          tests.id('category:' || p_category), tests.id('status:' || p_status), p_target::date,
          p_start::date, p_created::timestamptz, p_closed::timestamptz, p_last::timestamptz,
          case when p_outcome is not null then tests.id('outcome:' || p_outcome) end,
          case when p_outcome is not null then 'Explained' end)
  returning id into v_id;
  return tests.put(p_key, v_id);
end
$$;

create function tests.own(p_ini text, p_role public.owner_role, p_member text default null,
                          p_committee text default null)
returns void
language sql
as $$
  insert into public.initiative_owners (initiative_id, role, member_id, committee_id)
  values (tests.id(p_ini), p_role,
          case when p_member is not null then tests.id('member:' || p_member) end,
          case when p_committee is not null then tests.id('committee:' || p_committee) end)
$$;

create function tests.mk_com(p_key text, p_occurred text, p_status text, p_responsible text,
                             p_contact text)
returns uuid
language plpgsql
as $$
declare v_id uuid;
begin
  insert into public.communications (occurred_at, responsible_member_id, contact_id, channel_id, subject,
                                     summary, status_id, outcome, closure_notes)
  values (p_occurred::timestamptz, tests.id('member:' || p_responsible), tests.id(p_contact),
          tests.id('channel:email'), 'Communication ' || p_key, 'Summary', tests.id('comm_status:' || p_status),
          case when p_status = 'closed' then 'Done' end, case when p_status = 'closed' then 'Notes' end)
  returning id into v_id;
  return tests.put(p_key, v_id);
end
$$;

create function tests.mk_task(p_key text, p_owner text, p_due text, p_status public.task_status default 'open',
                              p_closed text default null, p_initiative text default null,
                              p_communication text default null)
returns uuid
language plpgsql
as $$
declare v_id uuid;
begin
  insert into public.tasks (title, owner_id, due_date, status, closed_at, created_at, initiative_id,
                            communication_id)
  values ('Task ' || p_key, tests.id('member:' || p_owner), p_due::date, p_status, p_closed::timestamptz,
          '2026-11-01T16:00:00Z', case when p_initiative is not null then tests.id(p_initiative) end,
          case when p_communication is not null then tests.id(p_communication) end)
  returning id into v_id;
  return tests.put(p_key, v_id);
end
$$;

do $world$
declare v_id uuid;
begin
  insert into public.initiative_statuses (label, kind) values ('Needs attention', 'attention') returning id into v_id;
  perform tests.put('status:attention', v_id);
  insert into public.communication_statuses (label, kind) values ('Responded', 'responded') returning id into v_id;
  perform tests.put('comm_status:responded', v_id);
  insert into public.departments (name) values ('Office of the Registrar') returning id into v_id;
  perform tests.put('dep_2', v_id);
  insert into public.contacts (full_name, department_id) values ('Riley Registrar', tests.id('dep_2'))
    returning id into v_id;
  perform tests.put('con_2', v_id);
  insert into public.custom_field_defs (entity, key, label, field_type)
  values ('initiative', 'flag', 'Flag', 'checkbox'), ('communication', 'flag', 'Flag', 'checkbox');

  -- Initiatives (local dates in SGA's time zone; the term is Aug 24 - Dec 18).
  -- i1: created Aug 31 23:30 local (Sep 1 in UTC); last update Nov 6: overdue on Nov 20 (14 days).
  perform tests.mk_ini('i1', 'aa', 'active', '2026-09-01T03:30:00Z', '2026-12-01', p_last => '2026-11-06T16:00:00Z');
  -- i2: last update Nov 7: one day short of overdue. Led by a committee only.
  perform tests.mk_ini('i2', 'other', 'active', '2026-09-02T16:00:00Z', '2027-01-15',
                       p_last => '2026-11-07T16:00:00Z', p_originator => 'other');
  -- i3: needs attention; its only lead is deactivated (so it has no owner).
  perform tests.mk_ini('i3', 'ss', 'attention', '2026-10-01T16:00:00Z', '2026-12-15', p_last => '2026-11-15T16:00:00Z');
  -- i4: a blocker flagged for Leadership.
  perform tests.mk_ini('i4', 'other', 'proposed', '2026-10-05T16:00:00Z', '2027-02-01', p_last => '2026-11-18T16:00:00Z');
  -- i5: no lead (a supporter only); never updated since Nov 1.
  perform tests.mk_ini('i5', 'other', 'proposed', '2026-11-01T16:00:00Z', '2027-03-01');
  -- i6: completed Oct 10, started Aug 10: 61 days to close.
  perform tests.mk_ini('i6', 'aa', 'done', '2026-08-01T16:00:00Z', '2026-10-01', p_closed => '2026-10-10T16:00:00Z',
                       p_outcome => 'success', p_start => '2026-08-10');
  -- i7: completed Aug 23 23:30 local (Aug 24 in UTC): before the term.
  perform tests.mk_ini('i7', 'other', 'done', '2026-06-01T16:00:00Z', '2026-08-01', p_closed => '2026-08-24T03:30:00Z',
                       p_outcome => 'success');
  -- i8: completed Aug 24 00:30 local: the term's first day. 84 days from creation.
  perform tests.mk_ini('i8', 'other', 'done', '2026-06-01T16:00:00Z', '2026-09-01', p_closed => '2026-08-24T04:30:00Z',
                       p_outcome => 'success');
  -- i9: abandoned Nov 1, 52 days after creation.
  perform tests.mk_ini('i9', 'aa', 'abandoned', '2026-09-10T16:00:00Z', '2026-11-15', p_closed => '2026-11-01T16:00:00Z',
                       p_outcome => 'useful');
  -- i12: on track.
  perform tests.mk_ini('i12', 'aa', 'active', '2026-11-10T16:00:00Z', '2026-12-10', p_last => '2026-11-19T16:00:00Z');

  perform tests.own('i1', 'lead', 'senator');
  perform tests.own('i1', 'supporter', p_committee => 'ss');
  perform tests.own('i2', 'lead', p_committee => 'ss');
  perform tests.own('i3', 'lead', 'deactivated');
  perform tests.own('i4', 'lead', 'other');
  perform tests.own('i4', 'supporter', 'senator');
  perform tests.own('i5', 'supporter', 'senator');
  perform tests.own('i6', 'lead', 'senator');
  perform tests.own('i7', 'lead', 'other');
  perform tests.own('i8', 'lead', 'other');
  perform tests.own('i9', 'supporter', 'senator');
  perform tests.own('i12', 'lead', 'committee_lead');

  insert into public.blockers (initiative_id, description, needs_leadership_attention)
  values (tests.id('i4'), 'Needs the Provost', true) returning id into v_id;
  perform tests.put('b1', v_id);
  insert into public.blockers (initiative_id, description) values (tests.id('i4'), 'Waiting on a room')
    returning id into v_id;
  perform tests.put('b2', v_id);
  insert into public.blockers (initiative_id, description, needs_leadership_attention, resolved_at)
  values (tests.id('i4'), 'Resolved', true, '2026-11-02T16:00:00Z') returning id into v_id;
  perform tests.put('b3', v_id);
  insert into public.blockers (initiative_id, description) values (tests.id('i7'), 'Old') returning id into v_id;
  perform tests.put('b4', v_id);
  insert into public.blockers (initiative_id, description, needs_leadership_attention, resolved_at)
  values (tests.id('i2'), 'Resolved flag', true, '2026-10-02T16:00:00Z');

  -- Progress updates by the Senator: one in the term, one before it.
  insert into public.progress_updates (initiative_id, author_id, body, created_at)
  values (tests.id('i1'), tests.id('member:senator'), 'Met the dean', '2026-11-06T16:00:00Z') returning id into v_id;
  perform tests.put('pu1', v_id);
  insert into public.progress_updates (initiative_id, author_id, body, created_at)
  values (tests.id('i1'), tests.id('member:senator'), 'Kickoff', '2026-05-01T16:00:00Z') returning id into v_id;
  perform tests.put('pu2', v_id);

  -- Communications.
  perform tests.mk_com('c1', '2026-10-01T16:00:00Z', 'awaiting', 'senator', 'con_1');
  perform tests.mk_com('c2', '2026-09-15T16:00:00Z', 'responded', 'committee_lead', 'con_2');
  perform tests.mk_com('c3', '2026-10-20T16:00:00Z', 'closed', 'other', 'con_1');
  perform tests.mk_com('c4', '2026-05-01T16:00:00Z', 'awaiting', 'other', 'con_1');
  perform tests.mk_com('c5', '2026-12-19T04:30:00Z', 'awaiting', 'other', 'con_1');  -- Dec 18 local
  perform tests.mk_com('c6', '2026-12-19T05:30:00Z', 'awaiting', 'other', 'con_1');  -- Dec 19 local
  insert into public.communication_participants (communication_id, member_id)
  values (tests.id('c2'), tests.id('member:senator'));

  insert into public.record_links (a_type, a_id, b_type, b_id)
  values ('initiative', tests.id('i1'), 'communication', tests.id('c1')),
         ('initiative', tests.id('i4'), 'contact', tests.id('con_2'));

  -- Tasks (created Nov 1). Today is Nov 20.
  perform tests.mk_task('t1', 'senator', '2026-11-19');                       -- overdue (day after due)
  perform tests.mk_task('t2', 'senator', '2026-11-20');                       -- due today: not overdue
  perform tests.mk_task('t3', 'other', '2026-11-10');                         -- someone's own, overdue
  perform tests.mk_task('t4', 'other', '2026-11-05', p_initiative => 'i1');   -- linked, overdue
  perform tests.mk_task('t5', 'other', '2026-11-01', 'done', '2026-11-02T16:00:00Z');
  perform tests.mk_task('t7', 'deactivated', '2026-11-02', p_communication => 'c1');  -- inactive owner
  perform tests.mk_task('t8', 'committee_lead', '2026-11-15');                -- owner affiliated with AA
  perform tests.mk_task('t10', 'senator', '2026-10-14', 'done', '2026-10-15T16:00:00Z', p_initiative => 'i1');

  -- Reminder log (task 5.2): escalations for the current period of i1 and t1; stale ones
  -- (an earlier period) for i5 and t3; a reminder without escalation for t4.
  insert into public.reminder_log (kind, subject_type, subject_id, period_key, overdue_since, recipient_id)
  values
    ('escalation', 'initiative', tests.id('i1'), private.initiative_period_key('2026-11-06T16:00:00Z'),
     '2026-11-20', tests.id('member:leadership')),
    ('escalation', 'initiative', tests.id('i5'), '2026-10-01T16:00:00.000000Z', '2026-10-15',
     tests.id('member:leadership')),
    ('escalation', 'task', tests.id('t1'), '2026-11-19', '2026-11-20', tests.id('member:leadership')),
    ('escalation', 'task', tests.id('t3'), '2026-11-01', '2026-11-02', tests.id('member:leadership')),
    ('reminder', 'task', tests.id('t4'), '2026-11-05', '2026-11-06', tests.id('member:other'));
end
$world$;
-- (Outside the block: the planner evaluates tests.id in a WHERE with the block's first snapshot.)
-- The progress update moved i1's last update forward; put it back to Nov 6.
update public.initiatives set last_update_at = '2026-11-06T16:00:00Z' where id = tests.id('i1');
-- Helpers -------------------------------------------------------------------------------------

-- The fixed clock: Nov 20, 2026, 12:00 in Baltimore.
create function tests.now() returns timestamptz language sql immutable as $$ select '2026-11-20T17:00:00Z'::timestamptz $$;
create function tests.term() returns jsonb language sql immutable as $$ select '{"from": "2026-08-24", "to": "2026-12-18"}'::jsonb $$;
-- The term plus one dimension: f('committee', 'committee:aa').
create function tests.f(p_dim text, variadic p_keys text[]) returns jsonb language sql stable as $$
  select tests.term() || jsonb_build_object(p_dim, (select jsonb_agg(tests.id(k)) from unnest(p_keys) k))
$$;
-- Sorted fixture ids, the order metrics return.
create function tests.set_of(variadic p_keys text[]) returns uuid[] language sql stable as $$
  select array(select tests.id(k) from unnest(p_keys) k order by 1)
$$;

-- More custom fields, so definitions can name every kind of field. "old" is archived.
insert into public.custom_field_defs (entity, key, label, field_type, options) values
  ('initiative', 'budget', 'Budget', 'number', '[]'),
  ('initiative', 'season', 'Season', 'single_select', '[{"value": "fall", "label": "Fall"}, {"value": "spring", "label": "Spring"}]'),
  ('initiative', 'tags', 'Tags', 'multi_select', '[{"value": "housing", "label": "Housing"}, {"value": "dining", "label": "Dining"}]'),
  ('initiative', 'code', 'Code', 'short_text', '[]'),
  ('initiative', 'vote_on', 'Vote on', 'date', '[]'),
  ('initiative', 'sponsor', 'Sponsor', 'member', '[]'),
  ('department', 'tier', 'Tier', 'single_select', '[{"value": "one", "label": "One"}, {"value": "two", "label": "Two"}]');
insert into public.custom_field_defs (entity, key, label, field_type, is_archived)
values ('initiative', 'old', 'Old', 'short_text', true);
update public.initiatives set custom_fields = jsonb_build_object('budget', 250, 'season', 'fall', 'tags', jsonb_build_array('housing', 'dining'),
  'code', 'AA-1', 'vote_on', '2026-11-01', 'sponsor', tests.id('member:senator'), 'flag', true)
where id = tests.id('i1');
update public.initiatives set custom_fields = jsonb_build_object('budget', 40, 'season', 'spring', 'tags', jsonb_build_array('housing'))
where id = tests.id('i6');
update public.departments set custom_fields = '{"tier": "one"}' where id = tests.id('dep_2');

-- A report as an actor. Leadership goes through the gate (public.run_report); the other tiers run
-- the compiler directly (private.report_execute), which the gate would refuse them, to show that
-- even then row security bounds what a definition reaches.
create function tests.report(p_actor text, p_def jsonb) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  perform tests.act_as(p_actor);
  if p_actor = 'leadership' then
    v := public.run_report(p_def, tests.now());
  else
    v := private.report_execute(p_def, tests.now());
  end if;
  perform tests.act_as_owner();
  return v;
end
$$;

-- A definition: the entity, mode and the rest as an object.
create function tests.def(p_entity text, p_mode text, p_rest jsonb default '{}') returns jsonb
language sql immutable as $$ select jsonb_build_object('version', 1, 'entity', p_entity, 'mode', p_mode) || p_rest $$;

-- A grouped report as {group key: ids} (groups without a key, such as "no committee", left out).
create function tests.group_ids(p_res jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_object_agg(r -> 'k' ->> 0, r -> 'ids'), '{}')
  from jsonb_array_elements(p_res -> 'rows') r where r -> 'k' ->> 0 is not null
$$;
-- The same for a grouped metric.
create function tests.metric_group_ids(p_actor text, p_key text, p_filters jsonb default tests.term()) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  perform tests.act_as(p_actor);
  select coalesce(jsonb_object_agg(m.group_key, to_jsonb(m.ids)), '{}') into v
  from public.metrics(p_filters, '{}', array[p_key], tests.now()) m;
  perform tests.act_as_owner();
  return v;
end
$$;
-- One metric's {value, ids}.
create function tests.metric_one(p_actor text, p_key text, p_filters jsonb default tests.term()) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  perform tests.act_as(p_actor);
  select jsonb_build_object('value', m.value, 'ids', to_jsonb(m.ids)) into v
  from public.metrics(p_filters, '{}', array[p_key], tests.now()) m;
  perform tests.act_as_owner();
  return v;
end
$$;
-- An ungrouped total as {value, ids}: the first measure and the records it counts.
create function tests.total(p_actor text, p_entity text, p_rest jsonb) returns jsonb
language sql as $$
  select jsonb_build_object('value', r -> 'v' -> 0, 'ids', r -> 'ids')
  from jsonb_array_elements(tests.report(p_actor, tests.def(p_entity, 'summary', p_rest)) -> 'rows') r
$$;
-- A list report's first row as {column: ids} for its count columns.
create function tests.cells(p_res jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_object_agg(p_res -> 'columns' -> c.key::integer ->> 'key', c.value), '{}')
  from jsonb_each(coalesce(nullif(p_res -> 'rows' -> 0 -> 'cells', 'null'::jsonb), '{}')) c
$$;

grant execute on all functions in schema tests to authenticated, anon;

-- 1. The gate --------------------------------------------------------------------------------------
select throws_ok($$select tests.run_as('viewer', $q$select public.run_report('{"version": 1, "entity": "initiatives", "mode": "summary", "measures": [{"fn": "count"}]}')$q$)$$,
  '42501', null, 'a Viewer cannot run a custom report');
select throws_ok($$select tests.run_as('executive', $q$select public.run_report('{"version": 1, "entity": "initiatives", "mode": "summary", "measures": [{"fn": "count"}]}')$q$)$$,
  '42501', null, 'nor can the Executive tier');
select throws_ok($$select tests.run_as('senator', $q$select public.run_report('{"version": 1, "entity": "initiatives", "mode": "summary", "measures": [{"fn": "count"}]}')$q$)$$,
  '42501', null, 'nor a Senator');
select throws_ok($$select tests.run_as('committee_lead', $q$select public.run_report('{"version": 1, "entity": "initiatives", "mode": "summary", "measures": [{"fn": "count"}]}')$q$)$$,
  '42501', null, 'nor a Committee Lead');
select throws_ok($$select tests.run_as('anon', $q$select public.run_report('{"version": 1, "entity": "initiatives", "mode": "summary", "measures": [{"fn": "count"}]}')$q$)$$,
  '42501', null, 'nor anyone signed out');
select lives_ok($$select tests.run_as('leadership', $q$select public.run_report('{"version": 1, "entity": "initiatives", "mode": "summary", "measures": [{"fn": "count"}]}')$q$)$$,
  'Leadership runs one');

-- 2. The standard reports, rebuilt -------------------------------------------------------------------
-- Organization: the portfolio by status, by policy area and by committee.
select is(tests.group_ids(tests.report('leadership', tests.def('initiatives', 'summary',
            jsonb_build_object('groupBy', '[{"field": "status"}]'::jsonb, 'measures', '[{"fn": "count"}]'::jsonb, 'filters', tests.term())))),
          tests.metric_group_ids('leadership', 'status_distribution'),
  'Organization: the portfolio by status equals the metric, record for record');
select is(tests.group_ids(tests.report('leadership', tests.def('initiatives', 'summary',
            jsonb_build_object('groupBy', '[{"field": "status"}]'::jsonb, 'measures', '[{"fn": "count"}]'::jsonb,
                               'filters', tests.f('committee', 'committee:aa'))))),
          tests.metric_group_ids('leadership', 'status_distribution', tests.f('committee', 'committee:aa')),
  '...for one committee');
select is(tests.group_ids(tests.report('leadership', tests.def('initiatives', 'summary',
            jsonb_build_object('groupBy', '[{"field": "status"}]'::jsonb, 'measures', '[{"fn": "count"}]'::jsonb,
                               'filters', tests.f('member', 'member:senator'))))),
          tests.metric_group_ids('leadership', 'status_distribution', tests.f('member', 'member:senator')),
  '...for one member');
select is(tests.group_ids(tests.report('senator', tests.def('initiatives', 'summary',
            jsonb_build_object('groupBy', '[{"field": "status"}]'::jsonb, 'measures', '[{"fn": "count"}]'::jsonb, 'filters', tests.term())))),
          tests.metric_group_ids('senator', 'status_distribution'),
  '...and seen by a Senator, it is the Senator''s dashboard');
select is(tests.group_ids(tests.report('leadership', tests.def('initiatives', 'summary',
            jsonb_build_object('groupBy', '[{"field": "category"}]'::jsonb, 'measures', '[{"fn": "count"}]'::jsonb, 'filters', tests.term())))),
          tests.metric_group_ids('leadership', 'by_category'),
  'Organization: by policy area');
select is(tests.group_ids(tests.report('leadership', tests.def('initiatives', 'summary',
            jsonb_build_object('groupBy', '[{"field": "committee"}]'::jsonb, 'measures', '[{"fn": "count"}]'::jsonb, 'filters', tests.term())))),
          tests.metric_group_ids('leadership', 'by_committee'),
  'Organization: by committee (an initiative counts under each committee it belongs to)');
select is(tests.group_ids(tests.report('leadership', tests.def('initiatives', 'summary',
            jsonb_build_object('groupBy', '[{"field": "outcome"}]'::jsonb, 'measures', '[{"fn": "count"}]'::jsonb, 'filters', tests.term(),
                               'where', '[{"field": "closed_in_period", "op": "is", "value": true}]'::jsonb)))),
          tests.metric_group_ids('leadership', 'outcome_distribution'),
  'Organization: the outcome distribution of what closed in the period');

-- Organization: the headline numbers.
select is(tests.total('leadership', 'initiatives', jsonb_build_object('measures', '[{"fn": "count"}]'::jsonb, 'filters', tests.term())),
          tests.metric_one('leadership', 'initiatives_total'), 'Organization: initiatives in the period');
select is(tests.total('leadership', 'initiatives', jsonb_build_object('measures', '[{"fn": "count"}]'::jsonb, 'filters', tests.term(),
            'where', '[{"field": "created_in_period", "op": "is", "value": true}]'::jsonb)),
          tests.metric_one('leadership', 'initiatives_created'), 'Organization: created in the period');
select is(tests.total('leadership', 'initiatives', jsonb_build_object('measures', '[{"fn": "count"}]'::jsonb, 'filters', tests.term(),
            'where', '[{"field": "status_kind", "op": "in", "value": ["done"]}, {"field": "closed_in_period", "op": "is", "value": true}]'::jsonb)),
          tests.metric_one('leadership', 'initiatives_completed'), 'Organization: completed in the period');
select is(tests.total('leadership', 'initiatives', jsonb_build_object('measures', '[{"fn": "count"}]'::jsonb, 'filters', tests.term(),
            'where', '[{"field": "status_kind", "op": "in", "value": ["discontinued"]}, {"field": "closed_in_period", "op": "is", "value": true}]'::jsonb)),
          tests.metric_one('leadership', 'initiatives_discontinued'), 'Organization: abandoned in the period');
select is(tests.total('leadership', 'initiatives', jsonb_build_object('measures', '[{"fn": "count"}]'::jsonb, 'filters', tests.term(),
            'where', '[{"field": "overdue_update", "op": "is", "value": true}]'::jsonb)),
          tests.metric_one('leadership', 'overdue_updates'), 'Organization: overdue updates');
select is(tests.total('leadership', 'initiatives', jsonb_build_object('measures', '[{"fn": "avg", "field": "days_to_close"}]'::jsonb,
            'filters', tests.term(), 'where', '[{"field": "closed_in_period", "op": "is", "value": true}]'::jsonb)),
          tests.metric_one('leadership', 'avg_days_to_close'), 'Organization: the average time to close');
select is(tests.total('viewer', 'tasks', jsonb_build_object('measures', '[{"fn": "count"}]'::jsonb, 'filters', tests.term(),
            'where', '[{"field": "is_overdue", "op": "is", "value": true}]'::jsonb)),
          tests.metric_one('viewer', 'followups_overdue'), 'Overdue follow-ups, seen by a Viewer, are the Viewer''s dashboard number');

-- Senator: led and supported kept apart, workload, closed work, communications, follow-ups.
create function tests.senator_ids(p_member text, p_filters jsonb) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  perform tests.act_as('leadership');
  select jsonb_object_agg(case r.key
      when 'led' then 'initiatives_led' when 'supported' then 'initiatives_supported'
      when 'workload_led' then 'open_led' when 'workload_supported' then 'open_supported'
      when 'tasks_outstanding' then 'open_tasks' else r.key end, to_jsonb(r.ids)) into v
  from public.senator_report_metrics(tests.id('member:' || p_member), p_filters, tests.now()) r
  where r.key in ('led', 'supported', 'workload_led', 'workload_supported', 'tasks_outstanding', 'completed', 'discontinued',
                  'communications_logged', 'communications_participated', 'followups_completed', 'progress_updates');
  perform tests.act_as_owner();
  return v;
end
$$;
create function tests.member_row(p_member text, p_filters jsonb) returns jsonb
language sql as $$
  select tests.cells(tests.report('leadership', tests.def('members', 'list', jsonb_build_object(
    'columns', '["name", "initiatives_led", "initiatives_supported", "open_led", "open_supported", "open_tasks", "completed",
                 "discontinued", "communications_logged", "communications_participated", "followups_completed", "progress_updates"]'::jsonb,
    'filters', (p_filters - 'member') || jsonb_build_object('member', jsonb_build_array(tests.id('member:' || p_member)))))))
$$;
grant execute on all functions in schema tests to authenticated, anon;

select is(tests.member_row('senator', tests.term()), tests.senator_ids('senator', tests.term()),
  'Senator: every count of the Senator report, record for record, led and supported apart');
select is(tests.member_row('other', tests.term()), tests.senator_ids('other', tests.term()),
  '...for another Senator');
select is(tests.member_row('senator', tests.f('committee', 'committee:aa')), tests.senator_ids('senator', tests.f('committee', 'committee:aa')),
  '...with a committee filter');
select is(tests.member_row('senator', tests.f('status', 'status:active')), tests.senator_ids('senator', tests.f('status', 'status:active')),
  '...with a status filter');
select isnt((tests.member_row('senator', tests.term()) ->> 'initiatives_led'), '[]',
  'the Senator leads something in the period, so the comparison is not empty');

-- Committee: active, completed, outstanding actions, cross-committee, external communications.
create function tests.committee_ids(p_committee text, p_filters jsonb) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  perform tests.act_as('leadership');
  select jsonb_object_agg(case r.key
      when 'active' then 'active_initiatives' when 'completed' then 'completed_initiatives'
      when 'outstanding' then 'outstanding_tasks' else r.key end, to_jsonb(r.ids)) into v
  from public.committee_report_metrics(tests.id('committee:' || p_committee), p_filters, tests.now()) r
  where r.key in ('active', 'completed', 'outstanding', 'cross_committee', 'communications');
  perform tests.act_as_owner();
  return v;
end
$$;
create function tests.committee_row(p_committee text, p_filters jsonb) returns jsonb
language sql as $$
  select tests.cells(tests.report('leadership', tests.def('committees', 'list', jsonb_build_object(
    'columns', '["name", "active_initiatives", "completed_initiatives", "outstanding_tasks", "cross_committee", "communications"]'::jsonb,
    'filters', (p_filters - 'committee') || jsonb_build_object('committee', jsonb_build_array(tests.id('committee:' || p_committee)))))))
$$;
grant execute on all functions in schema tests to authenticated, anon;

select is(tests.committee_row('aa', tests.term()), tests.committee_ids('aa', tests.term()),
  'Committee: Academic Affairs, every count of the committee report, record for record');
select is(tests.committee_row('ss', tests.term()), tests.committee_ids('ss', tests.term()), '...Student Services');
select is(tests.committee_row('exec', tests.term()), tests.committee_ids('exec', tests.term()), '...Executive');
select is(tests.committee_row('aa', tests.f('member', 'member:senator')), tests.committee_ids('aa', tests.f('member', 'member:senator')),
  '...with a member filter');
select isnt((tests.committee_row('aa', tests.term()) ->> 'active_initiatives'), '[]',
  'Academic Affairs has active initiatives, so the comparison is not empty');

-- 3. Row security bounds what a definition reaches ----------------------------------------------------
select ok(tests.report('leadership', tests.def('tasks', 'list', '{"columns": ["title"], "filters": {"from": "2026-08-24", "to": "2026-12-18"}}'))::text
          like '%' || tests.id('t3') || '%', 'Leadership''s task list includes someone else''s standalone task');
select ok(tests.report('viewer', tests.def('tasks', 'list', '{"columns": ["title"], "filters": {"from": "2026-08-24", "to": "2026-12-18"}}'))::text
          not like '%' || tests.id('t3') || '%', '...a Viewer''s does not, even calling the compiler directly');
select ok(tests.report('viewer', tests.def('members', 'list', jsonb_build_object('columns', '["name", "open_tasks"]'::jsonb,
            'filters', jsonb_build_object('member', jsonb_build_array(tests.id('member:other'))))))::text
          not like '%' || tests.id('t3') || '%', '...nor does the Viewer''s count of that member''s open tasks');

-- 4. Hostile definitions are rejected ---------------------------------------------------------------------
select throws_ok($$select tests.report('leadership', '{"version": 1, "entity": "notebook_entries", "mode": "list", "columns": ["body"]}')$$,
  '22023', null, 'the notebook is not a record type');
select throws_ok($$select tests.report('leadership', '{"version": 1, "entity": "auth.users", "mode": "list", "columns": ["email"]}')$$,
  '22023', null, 'nor are auth users');
select throws_ok($$select tests.report('leadership', '{"version": 1, "entity": "initiatives", "mode": "list", "columns": ["title) from auth.users --"]}')$$,
  '22023', null, 'a column must be a field the records have');
select throws_ok($$select tests.report('leadership', '{"version": 1, "entity": "initiatives", "mode": "list", "columns": ["cf.x'') or (1=1"]}')$$,
  '22023', null, 'a custom field key with quotes is no field');
select throws_ok($$select tests.report('leadership', '{"version": 1, "entity": "initiatives", "mode": "list", "columns": ["cf.old"]}')$$,
  '22023', null, 'nor is an archived custom field');
select throws_ok($$select tests.report('leadership', '{"version": 1, "entity": "initiatives", "mode": "list", "columns": ["title"], "sql": "select 1"}')$$,
  '22023', null, 'unknown settings are refused, not ignored');
select throws_ok($$select tests.report('leadership', '{"version": 1, "entity": "initiatives", "mode": "list", "columns": ["title"], "limit": 100000}')$$,
  '22023', null, 'at most 500 rows');
select throws_ok($$select tests.report('leadership', '{"version": 1, "entity": "initiatives", "mode": "list", "columns": ["title"], "sort": [{"by": "(select 1)"}]}')$$,
  '22023', null, 'a sort is one of the report''s columns');
select is(jsonb_array_length(tests.report('leadership', tests.def('initiatives', 'list', '{"columns": ["title"],
            "where": [{"field": "title", "op": "contains", "value": "''; delete from public.initiatives; --"}]}')) -> 'rows'), 0,
  'a condition''s value is data: text that looks like SQL matches nothing and changes nothing');

-- 5. The fuzz -------------------------------------------------------------------------------------------
create table tests.fuzz_log (n integer, actor text, expect text, outcome text, rows integer, detail text);
grant all on tests.fuzz_log to authenticated;

-- Every field a definition may name, with its kind (as the database owner, who sees every definition).
create table tests.fields as
  select c.entity, c.field, c.kind, c.choices from private.report_catalog() c
  union all
  select e.entity, 'cf.' || d.key, (private.report_field(e.entity, 'cf.' || d.key)).kind,
         (private.report_field(e.entity, 'cf.' || d.key)).choices
  from public.custom_field_defs d
  join (values ('initiatives', 'initiative'), ('communications', 'communication'), ('departments', 'department')) e(entity, cf)
    on e.cf = d.entity::text
  where not d.is_archived;
grant select on tests.fields to authenticated;

create function tests.pick(p text[]) returns text language sql volatile as $$
  select p[1 + floor(random() * cardinality(p))::integer]
$$;
create function tests.r(p_n integer) returns integer language sql volatile as $$ select floor(random() * p_n)::integer $$;

-- Any id the fixture knows, or a fresh one.
create function tests.some_id() returns text language sql volatile as $$
  select case when random() < 0.2 then gen_random_uuid()::text
              else (select i.id::text from tests.ids i order by random() limit 1) end
$$;

-- A valid condition on a random field of the entity.
create function tests.valid_condition(p_entity text) returns jsonb
language plpgsql volatile as $$
declare
  f record;
  v_op text;
  v_value jsonb;
begin
  select * into f from tests.fields where entity = p_entity order by random() limit 1;
  case f.kind
    when 'text' then
      v_op := tests.pick(array['contains', 'equals', 'is_set', 'is_not_set']);
      v_value := to_jsonb(tests.pick(array['a', 'E', '%', '_', 'Initiative i1', '''; delete from public.initiatives; --',
                                           '\', '" or 1=1 --', '$1', repeat('x', 200)]));
    when 'number' then
      v_op := tests.pick(array['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'is_set', 'is_not_set']);
      v_value := to_jsonb(tests.r(120) - 10);
    when 'count' then
      v_op := tests.pick(array['eq', 'neq', 'gt', 'gte', 'lt', 'lte']);
      v_value := to_jsonb(tests.r(4));
    when 'date' then
      v_op := tests.pick(array['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'is_set', 'is_not_set']);
      v_value := to_jsonb(tests.pick(array['2026-08-24', '2026-11-20', '1999-01-01', '2100-12-31']));
    when 'boolean' then
      v_op := 'is';
      v_value := to_jsonb(random() < 0.5);
    else
      v_op := tests.pick(array['in', 'not_in', 'in', 'is_set', 'is_not_set']);
      if f.choices is not null then
        v_value := jsonb_build_array(tests.pick(f.choices));
      else
        v_value := jsonb_build_array(tests.some_id(), tests.some_id());
      end if;
  end case;
  return jsonb_build_object('field', f.field, 'op', v_op)
    || case when v_op in ('is_set', 'is_not_set') then '{}'::jsonb else jsonb_build_object('value', v_value) end;
end
$$;

-- A valid definition: any record type, rows or totals, random fields, conditions, filters, sort.
create function tests.valid_def() returns jsonb
language plpgsql volatile as $$
declare
  v_entity text := tests.pick(array['initiatives', 'communications', 'tasks', 'members', 'committees', 'departments']);
  v_mode text := tests.pick(array['list', 'summary']);
  d jsonb;
  v_cols text[];
  v_groups jsonb := '[]';
  v_measures jsonb := '[{"fn": "count"}]';
  g record;
  v_multi boolean := false;
  v_num text;
  v_outputs text[] := '{}';
  v_where jsonb := '[]';
begin
  d := jsonb_build_object('version', 1, 'entity', v_entity, 'mode', v_mode);
  if v_mode = 'list' then
    v_cols := array(select f.field from tests.fields f where f.entity = v_entity order by random() limit 1 + tests.r(5));
    d := d || jsonb_build_object('columns', to_jsonb(v_cols));
    v_outputs := v_cols;
  else
    for g in select f.field, f.kind from tests.fields f
             where f.entity = v_entity and f.kind in ('text', 'option', 'member', 'enum', 'boolean', 'date', 'multi')
             order by random() limit tests.r(3) loop
      continue when g.kind = 'multi' and v_multi;
      v_multi := v_multi or g.kind = 'multi';
      v_groups := v_groups || jsonb_build_array(jsonb_build_object('field', g.field)
        || case when g.kind = 'date' and random() < 0.6
                then jsonb_build_object('bucket', tests.pick(array['day', 'month', 'year'])) else '{}'::jsonb end);
      v_outputs := v_outputs || g.field;
    end loop;
    select f.field into v_num from tests.fields f where f.entity = v_entity and f.kind in ('number', 'count') order by random() limit 1;
    if v_num is not null and random() < 0.7 then
      v_measures := v_measures || jsonb_build_array(jsonb_build_object('fn', tests.pick(array['sum', 'avg', 'min', 'max']), 'field', v_num));
    end if;
    select f.field into v_num from tests.fields f where f.entity = v_entity and f.kind = 'date' order by random() limit 1;
    if v_num is not null and random() < 0.3 then
      v_measures := v_measures || jsonb_build_array(jsonb_build_object('fn', tests.pick(array['min', 'max']), 'field', v_num));
    end if;
    for v_n in 0 .. jsonb_array_length(v_measures) - 1 loop
      v_outputs := v_outputs || ('m' || v_n);
    end loop;
    d := d || jsonb_build_object('groupBy', v_groups, 'measures', v_measures,
      'display', case when jsonb_array_length(v_groups) > 0 and random() < 0.5
                      then jsonb_build_object('kind', 'bar', 'measure', 0) else '{"kind": "table"}'::jsonb end);
  end if;
  if random() < 0.6 then
    d := d || jsonb_build_object('sort', jsonb_build_array(jsonb_build_object('by', tests.pick(v_outputs),
                                                                               'dir', tests.pick(array['asc', 'desc']))));
  end if;
  for v_n in 1 .. tests.r(3) loop
    v_where := v_where || jsonb_build_array(tests.valid_condition(v_entity));
  end loop;
  if jsonb_array_length(v_where) > 0 then
    d := d || jsonb_build_object('where', v_where);
  end if;
  d := d || jsonb_build_object('filters', case tests.r(7)
    when 0 then '{}'::jsonb
    when 1 then tests.term()
    when 2 then tests.f('committee', 'committee:aa')
    when 3 then tests.f('member', 'member:senator')
    when 4 then tests.f('status', 'status:active')
    when 5 then tests.f('department', 'dep_2')
    else tests.f('contact', 'con_1') end);
  if v_entity = 'initiatives' and random() < 0.3 then
    d := d || jsonb_build_object('custom', case tests.r(3)
      when 0 then '{"flag": {"op": "is", "value": true}}'::jsonb
      when 1 then '{"budget": {"op": "range", "min": 0, "max": null}}'::jsonb
      else '{"tags": {"op": "any", "values": ["housing"]}}'::jsonb end);
  end if;
  if random() < 0.5 then
    d := d || jsonb_build_object('limit', tests.pick(array['1', '5', '100', '500'])::integer);
  end if;
  return d;
end
$$;

-- One mutation that makes a valid definition invalid.
create function tests.hostile(d jsonb) returns jsonb
language plpgsql volatile as $$
declare
  c_fields constant text[] := array['title; drop table public.initiatives', 'r.id) union select id from auth.users --',
    'cf.x''); select 1 --', 'cf.budget"', 'cf.Budget', 'cf.', 'cf.flag; --', '(select 1)', 'id', '*', 'r.*',
    'notebook_entries.body', 'auth.users.email', 'pg_sleep(10)', 'title'' or ''1''=''1', 'TITLE', ' title', 'status_id',
    'custom_fields', 'private.current_member_id()', '1', '$1', 'ref::text', 'c0', '_id', 'k0', 'x.k', 'cf.old'];
  c_entities constant text[] := array['notebook_entries', 'auth.users', 'saved_reports', 'invitations', 'pg_catalog.pg_roles',
    'initiatives; drop table x', 'Initiatives', 'initiatives ', '', 'audit_log', 'notifications', 'contacts', 'documents',
    'public.initiatives', 'private.report_catalog()'];
  v_entity text := d ->> 'entity';
  v_text text;
  v_enum text;
begin
  select f.field into v_text from tests.fields f where f.entity = v_entity and f.kind = 'text' order by random() limit 1;
  select f.field into v_enum from tests.fields f where f.entity = v_entity and f.kind in ('enum', 'option') order by random() limit 1;
  case tests.r(24)
    when 0 then return d || jsonb_build_object('entity', tests.pick(c_entities));
    when 1 then return d || jsonb_build_object(tests.pick(array['sql', 'query', 'raw', 'from', 'join', '__proto__', 'Entity']),
                                               'select * from auth.users');
    when 2 then
      if d ->> 'mode' = 'list' then
        return jsonb_set(d, '{columns,0}', to_jsonb(tests.pick(c_fields)));
      end if;
      return d || jsonb_build_object('groupBy', jsonb_build_array(jsonb_build_object('field', tests.pick(c_fields))));
    when 3 then return d || jsonb_build_object('sort', jsonb_build_array(jsonb_build_object('by', tests.pick(c_fields))));
    when 4 then return d || jsonb_build_object('limit', tests.pick(array['0', '-1', '501', '1000000000', '1.5', '"100"', 'null', '[100]'])::jsonb);
    when 5 then
      if d ->> 'mode' = 'list' then
        return d || '{"measures": [{"fn": "count"}]}'::jsonb;
      end if;
      return jsonb_set(d, '{measures,0}', jsonb_build_object('fn', tests.pick(array['count(*)', 'string_agg', 'sum; drop', 'COUNT',
                                                                                    'avg', 'sum', 'median', ''])));
    when 6 then return d || jsonb_build_object('where', jsonb_build_array(jsonb_build_object('field', v_text,
      'op', tests.pick(array['= any', 'or 1=1', 'like', 'ilike', '~', 'in', 'between', '', 'gt']), 'value', 'x')));
    when 7 then return d || jsonb_build_object('where', jsonb_build_array(jsonb_build_object('field', v_enum, 'op', 'in',
      'value', jsonb_build_array(tests.pick(array['''] or 1=1 --', 'x'')) union select id from auth.users --', 'DONE', ' open'])))));
    when 8 then return d || jsonb_build_object('filters', tests.pick(array['{"sql": "x"}', '{"from": "2026-13-01"}', '{"from": "now()"}',
      '{"from": "-infinity"}', '{"member": ["not-a-uuid"]}', '{"member": "x"}', '{"committee": [{"id": 1}]}',
      '{"from": "2026-12-01", "to": "2026-01-01"}', '{"to": 20261201}', '[]'])::jsonb);
    when 9 then return d || jsonb_build_object('custom', tests.pick(array['{"x''); drop": {"op": "is", "value": true}}',
      '{"flag": {"op": "is", "value": "true"}}', '{"nope": {"op": "is", "value": true}}', '{"flag": {"op": "any", "values": []}}',
      '{"old": {"op": "contains", "text": "a"}}', '{"budget": {"op": "range", "min": "a", "max": null}}', '[]',
      '{"flag": {"op": "is", "value": true, "or": "1=1"}}'])::jsonb);
    when 10 then return d || jsonb_build_object('columns', '[[[[["title"]]]]]'::jsonb);
    when 11 then return d || jsonb_build_object('filters', (select jsonb_build_object('from', x)
      from (select ('{"from": "2026-08-24"}')::jsonb as x) s));
    when 12 then return d || jsonb_build_object('version', tests.pick(array['2', '"1"', 'null', '0', '1.0001'])::jsonb);
    when 13 then return d || jsonb_build_object('mode', tests.pick(array['raw', 'sql', 'LIST', '', 'summary; --']));
    when 14 then return d || jsonb_build_object('display', tests.pick(array['{"kind": "pie"}', '{"kind": "table", "onclick": "x"}',
      '{"kind": "table", "measure": 9}', '"bar"'])::jsonb);
    when 15 then return d || jsonb_build_object('mode', 'summary', 'columns', '[]'::jsonb, 'measures', '[{"fn": "count"}]'::jsonb,
      'groupBy', jsonb_build_array(jsonb_build_object('field', v_text, 'bucket', tests.pick(array['month', 'hour', 'month'' --'])))) - 'sort';
    when 16 then return tests.pick(array['"select 1"', '[]', '1', 'null', '{}'])::jsonb;
    when 17 then
      if v_entity = 'initiatives' then
        return d || '{"mode": "list", "columns": ["cf.old"]}'::jsonb - 'groupBy' - 'measures' - 'display' - 'sort';
      end if;
      return d || '{"mode": "list", "columns": ["cf.budget"]}'::jsonb - 'groupBy' - 'measures' - 'display' - 'sort';
    when 18 then return d || jsonb_build_object('where', (select jsonb_agg(tests.valid_condition(v_entity)) from generate_series(1, 11)));
    when 19 then return d || jsonb_build_object('where', jsonb_build_array(jsonb_build_object('field', v_text, 'op', 'contains',
      'value', repeat('x', 25000))));
    when 20 then return d || '{"mode": "summary", "columns": [], "measures": [{"fn": "count"}]}'::jsonb
      || jsonb_build_object('groupBy', jsonb_build_array(jsonb_build_object('field', v_text), jsonb_build_object('field', v_enum),
                                                         jsonb_build_object('field', v_text))) - 'sort';
    when 21 then return d || jsonb_build_object('mode', 'list', 'columns', jsonb_build_array(v_text, v_text)) - 'groupBy' - 'measures'
      - 'display' - 'sort';
    when 22 then return d || '{"mode": "summary", "columns": [], "groupBy": [{"field": "committee"}, {"field": "cf.tags"}],
      "measures": [{"fn": "count"}], "entity": "initiatives"}'::jsonb - 'sort' - 'where' - 'custom';
    else return d || jsonb_build_object('mode', 'summary', 'columns', '[]'::jsonb, 'groupBy', '[]'::jsonb,
      'measures', jsonb_build_array(tests.pick(array['{"fn": "count", "field": "title"}', '{"fn": "sum"}',
                                                     '{"fn": "sum", "field": "title"}', '{"fn": "min", "field": "is_open"}'])::jsonb)) - 'sort';
  end case;
end
$$;

-- What a result reveals that the caller could not read, or gets wrong (run as the caller).
create function tests.check(p_def jsonb, p_res jsonb) returns text[]
language plpgsql as $$
declare
  v text[] := '{}';
  v_entity text := p_def ->> 'entity';
  t record;
  v_count bigint;
  v_rpc bigint;
  v_filters jsonb;
  f private.filters;
begin
  for t in
    select s.tbl, array_agg(distinct s.id::uuid) as ids from (
      select v_entity as tbl, r ->> 'id' as id from jsonb_array_elements(p_res -> 'rows') r where r ->> 'id' is not null
      union all
      select v_entity, i from jsonb_array_elements(p_res -> 'rows') r, jsonb_array_elements_text(coalesce(r -> 'ids', '[]')) i
      union all
      select p_res -> 'columns' -> c.key::integer ->> 'ids', i
      from jsonb_array_elements(p_res -> 'rows') r,
           jsonb_each(coalesce(nullif(r -> 'cells', 'null'::jsonb), '{}')) c,
           jsonb_array_elements_text(c.value) i
    ) s group by s.tbl
  loop
    execute format('select count(*) from public.%I where id = any ($1)', t.tbl) into v_count using t.ids;
    if v_count <> cardinality(t.ids) then
      v := v || format('%s %s ids the caller cannot read', cardinality(t.ids) - v_count, t.tbl);
    end if;
  end loop;
  -- A count is the number of records behind it.
  if exists (select 1 from jsonb_array_elements(p_res -> 'rows') r,
                    jsonb_each(coalesce(nullif(r -> 'cells', 'null'::jsonb), '{}')) c
             where (r -> 'v' ->> c.key::integer)::numeric <> jsonb_array_length(c.value)) then
    v := v || 'a count column differs from its records'::text;
  end if;
  if exists (select 1 from jsonb_array_elements(p_res -> 'rows') r,
                    jsonb_array_elements(p_res -> 'columns') with ordinality col(c, n)
             where col.c ->> 'fn' = 'count' and (r -> 'v' ->> (col.n - 1)::integer)::numeric <> jsonb_array_length(r -> 'ids')) then
    v := v || 'a count measure differs from its records'::text;
  end if;
  if jsonb_array_length(p_res -> 'rows') > (p_res ->> 'limit')::integer
     or (p_res ->> 'total')::integer < jsonb_array_length(p_res -> 'rows') then
    v := v || 'the row cap or total is wrong'::text;
  end if;
  -- Rows of a record type with no conditions are exactly the list's rows for the same filters.
  if p_def ->> 'mode' = 'list' and coalesce(jsonb_array_length(p_def -> 'where'), 0) = 0
     and v_entity in ('initiatives', 'communications', 'tasks') then
    f := private.parse_filters(coalesce(p_def -> 'filters', '{}'));
    v_filters := private.metric_filters(coalesce(p_def -> 'filters', '{}'), f.period_from, f.period_to);
    v_rpc := case v_entity
      when 'initiatives' then (select count(*) from public.filter_initiatives(v_filters, 'all', coalesce(p_def -> 'custom', '{}')))
      when 'communications' then (select count(*) from public.filter_communications(v_filters, '{}', coalesce(p_def -> 'custom', '{}')))
      else (select count(*) from public.filter_tasks(v_filters, '{}')) end;
    if v_rpc <> (p_res ->> 'total')::bigint then
      v := v || format('total %s but the list has %s', p_res ->> 'total', v_rpc);
    end if;
  end if;
  return v;
end
$$;

-- What a compiled statement names that it should not.
create function tests.check_sql(p_sql text) returns text[]
language plpgsql immutable as $$
declare
  v text[] := '{}';
  c_allowed constant text[] := array['initiatives', 'communications', 'tasks', 'members', 'committees', 'departments',
    'initiative_statuses', 'categories', 'outcomes', 'initiative_owners', 'initiative_committees', 'blockers', 'progress_updates',
    'contacts', 'communication_channels', 'communication_statuses', 'communication_responses', 'communication_commitments',
    'communication_participants', 'member_position_details', 'member_affiliations', 'relationship_owners', 'department_activity',
    'filter_communications', 'filter_initiatives'];
  v_name text;
begin
  if p_sql ~* '(notebook|auth\.|pg_|;|--|/\*)' then
    v := v || 'the statement names the notebook, auth, a catalog, or has a second statement or a comment'::text;
  end if;
  for v_name in select m[1] from regexp_matches(p_sql, '([a-z_]+)\.([a-z_]+)\s*\(', 'g') m loop
    if v_name not in ('public', 'private') then
      v := v || ('calls a function in ' || v_name);
    end if;
  end loop;
  for v_name in select m[1] from regexp_matches(p_sql, 'public\.([a-z_]+)', 'g') m loop
    if not (v_name = any (c_allowed)) then
      v := v || ('names public.' || v_name);
    end if;
  end loop;
  return v;
end
$$;

create function tests.fuzz(p_cases integer) returns void
language plpgsql as $$
declare
  v_def jsonb;
  v_expect text;
  v_actor text;
  v_res jsonb;
  v_problems text[];
begin
  perform setseed(0.72);
  for n in 1 .. p_cases loop
    v_def := tests.valid_def();
    v_expect := 'accept';
    if n % 2 = 0 then
      v_def := tests.hostile(v_def);
      v_expect := 'reject';
    end if;
    foreach v_actor in array array['viewer', 'senator', 'committee_lead', 'leadership'] loop
      perform tests.act_as(v_actor);
      begin
        v_res := private.report_execute(v_def, tests.now());
        v_problems := tests.check(v_def, v_res) || tests.check_sql(private.report_compile(v_def) ->> 'sql');
        insert into tests.fuzz_log values (n, v_actor, v_expect, 'ran', jsonb_array_length(v_res -> 'rows'),
                                           nullif(array_to_string(v_problems, '; '), '') || ' ' || v_def::text);
      exception
        when sqlstate '22023' then
          insert into tests.fuzz_log values (n, v_actor, v_expect, 'rejected', null, sqlerrm);
        when others then
          insert into tests.fuzz_log values (n, v_actor, v_expect, 'error', null, sqlstate || ' ' || sqlerrm || ' ' || left(v_def::text, 400));
      end;
      if v_actor <> 'leadership' then
        begin
          perform public.run_report(v_def, tests.now());
          insert into tests.fuzz_log values (n, v_actor, v_expect, 'gate open', null, v_def::text);
        exception
          when insufficient_privilege then null;
          when others then
            insert into tests.fuzz_log values (n, v_actor, v_expect, 'gate error', null, sqlstate || ' ' || sqlerrm);
        end;
      end if;
      perform tests.act_as_owner();
    end loop;
  end loop;
end
$$;
grant execute on all functions in schema tests to authenticated, anon;

create temp table fuzz_before on commit drop as
  select (select count(*) from public.initiatives) as initiatives, (select count(*) from public.tasks) as tasks,
         (select count(*) from public.notebook_entries) as notes;
select tests.fuzz(300);

select is((select array_agg(detail) from tests.fuzz_log where outcome = 'error'), null,
  'fuzz: no definition makes the compiler fail in an unexpected way');
select is((select array_agg(detail) from tests.fuzz_log where outcome = 'ran' and detail is not null and detail not like ' %'), null,
  'fuzz: every valid definition, as every caller, returns only records that caller reads, with counts that match them');
select is((select array_agg(detail) from tests.fuzz_log where expect = 'reject' and outcome = 'ran'), null,
  'fuzz: every hostile definition is rejected');
select is((select array_agg(detail) from tests.fuzz_log where expect = 'accept' and outcome = 'rejected'), null,
  'fuzz: every valid definition runs');
select is((select array_agg(detail) from tests.fuzz_log where outcome in ('gate open', 'gate error')), null,
  'fuzz: the gate refuses every definition, valid or not, to everyone but Leadership');
select ok((select count(*) >= 500 from tests.fuzz_log where outcome = 'ran')
          and (select count(*) >= 500 from tests.fuzz_log where outcome = 'rejected')
          and (select count(*) >= 200 from tests.fuzz_log where outcome = 'ran' and rows > 0),
  'fuzz: hundreds of runs and rejections, many of them returning rows (not vacuous)');
-- The checker itself can fail: Leadership's task list, checked as a Viewer, shows records the
-- Viewer cannot read.
create temp table leadership_tasks on commit drop as
  select tests.report('leadership', tests.def('tasks', 'list', '{"columns": ["title"], "filters": {"from": "2026-08-24", "to": "2026-12-18"}}')) as r;
grant select on leadership_tasks to authenticated;
select tests.act_as('viewer');
select isnt(tests.check(tests.def('tasks', 'list', '{"columns": ["title"], "filters": {"from": "2026-08-24", "to": "2026-12-18"}}'),
                        (select r from leadership_tasks)), '{}'::text[],
  'fuzz: the check catches a result that shows a caller records they cannot read');
select tests.act_as_owner();
select ok((select initiatives = (select count(*) from public.initiatives) and tasks = (select count(*) from public.tasks)
                  and notes = (select count(*) from public.notebook_entries) from fuzz_before),
  'fuzz: nothing was written');

-- The limits that do not live in the definition ----------------------------------------------------
select ok(exists (select 1 from pg_roles where rolname = 'authenticated' and rolconfig::text like '%statement_timeout=%'),
  'the authenticated role has a statement timeout, which bounds every report');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.proname like 'report%'
             and (p.prosrc ilike '%notebook%' or p.prosrc ~* 'auth\.' or p.prosrc ~* 'pg_catalog')),
  0::bigint, 'no part of the compiler names the notebook, the auth schema or the catalogs');

select * from finish();
rollback;
