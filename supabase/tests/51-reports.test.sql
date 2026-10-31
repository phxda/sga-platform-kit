-- Task 7.1: the standard reports read the same numbers as the Home Dashboard. The
-- Organization report is public.metrics; the dashboard's cards are public.dashboard_cards.
-- For one fixed world and clock, under each filter dimension and for each kind of caller,
-- every card equals the metric of the same key (value and ids); the grouped numbers a
-- report shows add up to the totals they split; a committee report's completed initiatives
-- are exactly the dashboard's completed for that committee; and a Senator's completed are
-- among the initiatives the dashboard counts for that member.
begin;
\ir fixtures/rls.psql
select plan(21);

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

-- One metric's value and ids, as an actor.
create function tests.metric(p_actor text, p_key text, p_filters jsonb default tests.term(),
                             p_now timestamptz default tests.now(), p_custom jsonb default '{}')
returns table (value numeric, ids uuid[])
language plpgsql
as $$
begin
  perform tests.act_as(p_actor);
  return query select m.value, m.ids from public.metrics(p_filters, p_custom, array[p_key], p_now) m;
  perform tests.act_as_owner();
end
$$;
create function tests.ids_of(p_key text, p_filters jsonb default tests.term(), p_actor text default 'leadership',
                             p_now timestamptz default tests.now())
returns uuid[] language sql as $$ select ids from tests.metric(p_actor, p_key, p_filters, p_now) $$;
create function tests.value_of(p_key text, p_filters jsonb default tests.term(), p_actor text default 'leadership',
                               p_now timestamptz default tests.now())
returns numeric language sql as $$ select value from tests.metric(p_actor, p_key, p_filters, p_now) $$;

-- A grouped metric as {group: value}.
create function tests.groups(p_key text, p_filters jsonb default tests.term()) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  perform tests.act_as('leadership');
  select jsonb_object_agg(m.group_key, m.value) into v
  from public.metrics(p_filters, '{}', array[p_key], tests.now()) m;
  perform tests.act_as_owner();
  return coalesce(v, '{}');
end
$$;

-- A report metric's ids (group_key null) or a group's ids.
create function tests.senator(p_key text, p_group text default null, p_member text default 'senator',
                              p_actor text default 'leadership') returns uuid[]
language plpgsql as $$
declare v uuid[];
begin
  perform tests.act_as(p_actor);
  select r.ids into v from private.senator_report_core(tests.id('member:' || p_member), tests.term(), tests.now()) r
  where r.key = p_key and r.group_key is not distinct from p_group;
  perform tests.act_as_owner();
  return v;
end
$$;
create function tests.committee(p_key text, p_group text default null, p_committee text default 'aa')
returns table (value numeric, ids uuid[])
language plpgsql as $$
begin
  perform tests.act_as('leadership');
  return query select r.value, r.ids
  from public.committee_report_metrics(tests.id('committee:' || p_committee), tests.term(), tests.now()) r
  where r.key = p_key and r.group_key is not distinct from p_group;
  perform tests.act_as_owner();
end
$$;


grant execute on all functions in schema tests to authenticated, anon;

-- Cards against metrics ------------------------------------------------------------------------
-- Every problem found for one caller and filter set: a card whose value or ids differ from the
-- metric of the same key. Empty means the dashboard and the report agree.
create function tests.card_vs_metric(p_actor text, p_filters jsonb) returns text[]
language plpgsql as $$
declare
  v text[] := '{}';
  c record;
  m record;
  v_now constant timestamptz := tests.now();
begin
  perform tests.act_as(p_actor);
  for c in select * from public.dashboard_cards(p_filters, '{}', v_now) loop
    select * into m from public.metrics(p_filters, '{}', array[c.key], v_now) x
    where x.group_key is null;
    if m.value is distinct from c.value or m.ids is distinct from c.ids then
      v := v || c.key;
    end if;
  end loop;
  perform tests.act_as_owner();
  return v;
end
$$;

select is(tests.card_vs_metric('leadership', tests.term()), '{}'::text[], 'Leadership, the term: every card equals its report number');
select is(tests.card_vs_metric('leadership', tests.f('committee', 'committee:aa')), '{}'::text[], 'Leadership, one committee');
select is(tests.card_vs_metric('leadership', tests.f('member', 'member:senator')), '{}'::text[], 'Leadership, one member');
select is(tests.card_vs_metric('leadership', tests.f('status', 'status:active')), '{}'::text[], 'Leadership, one status');
select is(tests.card_vs_metric('senator', tests.term()), '{}'::text[], 'a Senator, the term');
select is(tests.card_vs_metric('senator', tests.f('committee', 'committee:aa')), '{}'::text[], 'a Senator, one committee');
select is(tests.card_vs_metric('senator', tests.f('member', 'member:senator')), '{}'::text[], 'a Senator, one member');
select is(tests.card_vs_metric('senator', tests.f('status', 'status:active')), '{}'::text[], 'a Senator, one status');
select is(tests.card_vs_metric('viewer', tests.term()), '{}'::text[], 'a Viewer, the term');
select is(tests.card_vs_metric('viewer', tests.f('committee', 'committee:aa')), '{}'::text[], 'a Viewer, one committee');
select is(tests.card_vs_metric('viewer', tests.f('member', 'member:senator')), '{}'::text[], 'a Viewer, one member');
select is(tests.card_vs_metric('viewer', tests.f('status', 'status:active')), '{}'::text[], 'a Viewer, one status');

-- The grouped numbers split the totals they sit under ------------------------------------------------
create function tests.sum_of(p_key text, p_filters jsonb default tests.term()) returns numeric
language sql as $$ select coalesce(sum(g.value::numeric), 0) from jsonb_each_text(tests.groups(p_key, p_filters)) g(k, value) $$;

grant execute on all functions in schema tests to authenticated, anon;

select is(tests.sum_of('status_distribution'), tests.value_of('initiatives_total'),
  'the portfolio by status adds up to the initiatives in the period');
select is(tests.sum_of('kind_distribution'), tests.value_of('initiatives_total'),
  'the portfolio by kind adds up to the initiatives in the period');
select is(tests.sum_of('by_category'), tests.value_of('initiatives_total'),
  'the portfolio by policy area adds up to the initiatives in the period');
select is(tests.sum_of('closed_by_kind'),
  tests.value_of('initiatives_completed') + tests.value_of('initiatives_discontinued'),
  'closed by kind is the completed and the abandoned');
select is(tests.ids_of('avg_days_to_close'),
  array(select u from unnest(tests.ids_of('initiatives_completed') || tests.ids_of('initiatives_discontinued')) u order by 1),
  'the average time to close averages exactly the initiatives closed in the period');

-- The committee and Senator reports agree with the dashboard ----------------------------------------------
select is((select ids from tests.committee('completed', null, 'aa')), tests.ids_of('initiatives_completed', tests.f('committee', 'committee:aa')),
  'Academic Affairs report: completed equals the dashboard''s for that committee');
select is((select ids from tests.committee('completed', null, 'ss')), tests.ids_of('initiatives_completed', tests.f('committee', 'committee:ss')),
  'Student Services report: completed equals the dashboard''s for that committee');
select is((select ids from tests.committee('completed', null, 'exec')), tests.ids_of('initiatives_completed', tests.f('committee', 'committee:exec')),
  'Executive report: completed equals the dashboard''s for that committee');
select ok(coalesce(tests.senator('completed'), '{}') <@ tests.ids_of('initiatives_completed', tests.f('member', 'member:senator')),
  'a Senator''s completed are among the initiatives the dashboard counts for that member');

select * from finish();
rollback;
