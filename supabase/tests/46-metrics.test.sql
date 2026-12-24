-- Task 6.1: the metrics layer (ARCHITECTURE.md section 8) over a fixed, known dataset and a
-- fixed clock (Nov 20, 2026 in America/New_York). Each metric's value under each filter
-- dimension; edge cases (the overdue boundary day, abandoned vs completed, committee-owned
-- and inactive leads, period boundaries in SGA's time zone); every card's count equals the
-- length of its ID list and the list equals what the matching list RPC returns for the same
-- filters; anon cannot execute; a Viewer only counts what row security lets them read.
begin;
\ir fixtures/rls.psql
select plan(181);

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

-- What the list a card opens shows for the same filters, built from the list RPCs
-- (filter_initiatives with its status filter, filter_communications with its commStatus
-- list, filter_tasks) and, for the Needs attention groups, the section 15 "stuck" SQL.
create function tests.list_ids(p_key text, p_filters jsonb, p_now timestamptz) returns uuid[]
language plpgsql stable as $$
declare
  f private.filters := private.parse_filters(p_filters);
  v_today date := private.app_today(p_now);
  v_n integer := (select s.overdue_update_days from public.settings s where s.id);
  v_kinds public.status_kind[];
  v_st uuid[];
begin
  if p_key in ('initiatives_in_progress', 'initiatives_completed') then
    v_kinds := case p_key when 'initiatives_in_progress' then '{active,attention}'::public.status_kind[]
                          else '{done}'::public.status_kind[] end;
    v_st := array(select s.id from public.initiative_statuses s
                  where s.kind = any (v_kinds) and (cardinality(f.status) = 0 or s.id = any (f.status)));
    if cardinality(v_st) = 0 then return '{}'; end if;
    return array(select i.id from public.filter_initiatives(p_filters || jsonb_build_object('status', to_jsonb(v_st))) i
                 where p_key = 'initiatives_in_progress'
                    or private.local_date(i.closed_at) between f.period_from and f.period_to
                 order by 1);
  end if;
  return case p_key
    when 'initiatives_total' then array(select i.id from public.filter_initiatives(p_filters) i order by 1)
    when 'roadblocks' then array(
      select i.id from public.filter_initiatives(p_filters) i
      join public.initiative_statuses s on s.id = i.status_id
      where s.kind not in ('done', 'discontinued')
        and (s.kind = 'attention' or exists (select 1 from public.blockers b where b.initiative_id = i.id
               and b.resolved_at is null and b.needs_leadership_attention))
      order by 1)
    when 'overdue_updates' then array(
      select i.id from public.filter_initiatives(p_filters) i
      join public.initiative_statuses s on s.id = i.status_id
      where s.kind not in ('done', 'discontinued') and private.local_date(i.last_update_at) + v_n <= v_today
      order by 1)
    when 'unowned' then array(
      select i.id from public.filter_initiatives(p_filters) i
      join public.initiative_statuses s on s.id = i.status_id
      where s.kind not in ('done', 'discontinued')
        and not exists (select 1 from public.initiative_owners o left join public.members m on m.id = o.member_id
                        where o.initiative_id = i.id and o.role = 'lead'
                          and (o.committee_id is not null or m.status = 'active'))
      order by 1)
    when 'blockers_open' then array(
      select b.id from public.blockers b join public.filter_initiatives(p_filters) i on i.id = b.initiative_id
      join public.initiative_statuses s on s.id = i.status_id
      where b.resolved_at is null and s.kind not in ('done', 'discontinued') order by 1)
    when 'communications_active' then array(
      select c.id from public.filter_communications(p_filters || '{"from": "-infinity"}',
        jsonb_build_object('status', (select jsonb_agg(s.id) from public.communication_statuses s where s.kind <> 'closed'))) c
      order by 1)
    when 'communications_pending' then array(
      select c.id from public.filter_communications(p_filters || '{"from": "-infinity"}',
        jsonb_build_object('status', (select jsonb_agg(s.id) from public.communication_statuses s
                                      where s.kind = 'awaiting_response'))) c
      order by 1)
    when 'followups_overdue' then array(
      select t.id from public.filter_tasks(p_filters, jsonb_build_object('status', '["open"]'::jsonb,
                                                                         'due_to', v_today - 1)) t
      order by 1)
  end;
end
$$;

-- Every problem found for one actor and filter set: a count that is not the length of its
-- ids, duplicate ids, or a card whose ids differ from its list. Empty means all is well.
create function tests.card_problems(p_actor text, p_filters jsonb, p_now timestamptz default tests.now())
returns text[]
language plpgsql as $$
declare
  v text[] := '{}';
  r record;
begin
  perform tests.act_as(p_actor);
  for r in select * from public.metrics(p_filters, '{}', null, p_now) loop
    if r.key not like 'avg_days%' and r.value is distinct from cardinality(r.ids)::numeric then
      v := v || (r.key || coalesce('/' || r.group_key, '') || ': count');
    end if;
    if cardinality(r.ids) <> (select count(distinct u) from unnest(r.ids) u) then
      v := v || (r.key || ': duplicate ids');
    end if;
    if r.group_key is null and r.key in ('initiatives_total', 'initiatives_in_progress', 'initiatives_completed',
        'roadblocks', 'overdue_updates', 'unowned', 'blockers_open', 'communications_active',
        'communications_pending', 'followups_overdue')
       and r.ids is distinct from tests.list_ids(r.key, p_filters, p_now) then
      v := v || (r.key || ': list');
    end if;
  end loop;
  for r in select * from public.dashboard_cards(p_filters, '{}', p_now) loop
    if r.value is distinct from cardinality(r.ids)::numeric then
      v := v || ('card ' || r.key || ': count');
    end if;
  end loop;
  perform tests.act_as_owner();
  return v;
end
$$;

-- Report rows whose count is not the length of their ids.
create function tests.report_problems(p_actor text) returns text[]
language plpgsql as $$
declare v text[];
begin
  perform tests.act_as(p_actor);
  select coalesce(array_agg(r.key), '{}') into v from (
    select s.key, s.value, s.ids from private.senator_report_core(tests.id('member:senator'), tests.term(), tests.now()) s
    union all
    select c.key, c.value, c.ids from private.committee_report_core(tests.id('committee:aa'), tests.term(), tests.now()) c
    where c.key <> 'goals_progress'
    union all
    select c.key, c.value, c.ids from private.committee_report_core(tests.id('committee:ss'), tests.term(), tests.now()) c
    where c.key <> 'goals_progress'
  ) r where r.value is distinct from cardinality(r.ids)::numeric;
  perform tests.act_as_owner();
  return v;
end
$$;

-- IDs a metric returned that the actor cannot read: must always be none.
create function tests.unreadable_ids(p_actor text) returns bigint
language plpgsql as $$
declare v bigint;
begin
  perform tests.act_as(p_actor);
  select count(*) into v
  from (
    select m.ids from public.metrics(tests.term(), '{}', null, tests.now()) m
    union all
    select s.ids from private.senator_report_core(tests.id('member:senator'), tests.term(), tests.now()) s
    union all
    select c.ids from private.committee_report_core(tests.id('committee:aa'), tests.term(), tests.now()) c
  ) x, unnest(x.ids) u(id)
  where not exists (select 1 from public.initiatives i where i.id = u.id)
    and not exists (select 1 from public.communications c where c.id = u.id)
    and not exists (select 1 from public.tasks t where t.id = u.id)
    and not exists (select 1 from public.blockers b where b.id = u.id)
    and not exists (select 1 from public.progress_updates p where p.id = u.id);
  perform tests.act_as_owner();
  return v;
end
$$;

grant execute on all functions in schema tests to authenticated, anon;

-- Privileges -----------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.metrics(jsonb, jsonb, text[], timestamptz)', 'execute'),
  'anon cannot execute metrics');
select ok(not has_function_privilege('anon', 'public.dashboard_cards(jsonb, jsonb, timestamptz)', 'execute'),
  'nor dashboard_cards');
select ok(not has_function_privilege('anon', 'public.senator_report_metrics(uuid, jsonb, timestamptz)', 'execute'),
  'nor senator_report_metrics');
select ok(not has_function_privilege('anon', 'public.committee_report_metrics(uuid, jsonb, timestamptz)', 'execute'),
  'nor committee_report_metrics');
select ok(not has_function_privilege('anon', 'public.filter_tasks(jsonb, jsonb)', 'execute'), 'nor filter_tasks');
select ok(not has_function_privilege('anon', 'public.previous_period(date, date)', 'execute'), 'nor previous_period');
select ok(not tests.can_as('anon', $$select * from public.metrics()$$), 'an anonymous call is refused');
select ok(has_function_privilege('authenticated', 'public.metrics(jsonb, jsonb, text[], timestamptz)', 'execute')
  and has_function_privilege('authenticated', 'public.dashboard_cards(jsonb, jsonb, timestamptz)', 'execute')
  and has_function_privilege('authenticated', 'public.senator_report_metrics(uuid, jsonb, timestamptz)', 'execute')
  and has_function_privilege('authenticated', 'public.committee_report_metrics(uuid, jsonb, timestamptz)', 'execute'),
  'signed-in members can');
select ok((select bool_and(not p.prosecdef) from pg_proc p
  where p.oid in ('public.metrics(jsonb, jsonb, text[], timestamptz)'::regprocedure,
                  'public.dashboard_cards(jsonb, jsonb, timestamptz)'::regprocedure,
                  'public.senator_report_metrics(uuid, jsonb, timestamptz)'::regprocedure,
                  'public.committee_report_metrics(uuid, jsonb, timestamptz)'::regprocedure,
                  'public.filter_tasks(jsonb, jsonb)'::regprocedure)),
  'every metric function is security invoker');

-- The dashboard numbers, no filters but the term ------------------------------------------------
select is(tests.ids_of('initiatives_total'), tests.set_of('i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i8', 'i9', 'i12'),
  'total: active in the term; i7 closed Aug 23 local (Aug 24 UTC) is out, i8 closed Aug 24 local is in');
select is(tests.ids_of('initiatives_in_progress'), tests.set_of('i1', 'i2', 'i3', 'i12'),
  'in progress: kinds active and attention');
select is(tests.ids_of('initiatives_completed'), tests.set_of('i6', 'i8'), 'completed: done and closed in the term');
select is(tests.ids_of('initiatives_discontinued'), tests.set_of('i9'), 'abandoned counts as discontinued, not completed');
select is(tests.ids_of('initiatives_created'), tests.set_of('i1', 'i2', 'i3', 'i4', 'i5', 'i9', 'i12'),
  'created in the term (i1 on Aug 31 local is not)');
select is(tests.ids_of('initiatives_created', '{"from": "2026-08-01", "to": "2026-08-31"}'), tests.set_of('i1', 'i6'),
  'i1 was created on Aug 31 in SGA''s time zone');
select is(tests.ids_of('roadblocks'), tests.set_of('i3', 'i4'),
  'roadblocks: kind attention, or an open blocker for Leadership (a resolved one does not count)');
select is(tests.ids_of('overdue_updates'), tests.set_of('i1', 'i5'),
  'overdue updates: 14 days without an update on the 14th day (i1), not on the 13th (i2)');
select is(tests.ids_of('unowned'), tests.set_of('i3', 'i5'),
  'unowned: a deactivated lead or only supporters; a committee lead (i2) counts as an owner');
select is(tests.ids_of('blockers_open'), tests.set_of('b1', 'b2'), 'unresolved blockers on initiatives in the term');
select is(tests.value_of('avg_days_to_close'), 65.7::numeric,
  'average time to close: (61 + 84 + 52) / 3 days, completed and abandoned alike');
select is(tests.ids_of('avg_days_to_close'), tests.set_of('i6', 'i8', 'i9'), 'over the initiatives closed in the term');
select is(tests.ids_of('communications_active'), tests.set_of('c1', 'c2', 'c4', 'c5'),
  'active communications: not closed, occurred by Dec 18 local (c5 at 23:30), whenever they started (c4)');
select is(tests.ids_of('communications_pending'), tests.set_of('c1', 'c4', 'c5'), 'pending: awaiting a response');
select is(tests.ids_of('followups_overdue'), tests.set_of('t1', 't3', 't4', 't7', 't8'),
  'overdue follow-ups: open and due before today (t2, due today, is not); an inactive owner''s still counts');
select is(tests.ids_of('followups_due_soon'), tests.set_of('t2'), 'due soon: today to today + 7');
select is(tests.ids_of('overdue_updates_escalated'), tests.set_of('i1'),
  'escalated: an escalation row for the initiative''s current period (i5''s is for an earlier period)');
select is(tests.ids_of('followups_overdue_escalated'), tests.set_of('t1'),
  'and for tasks (t3''s escalation is stale, t4 was only reminded)');

-- The clock -----------------------------------------------------------------------------------
select is(tests.ids_of('overdue_updates', p_now => '2026-11-21T03:00:00Z'), tests.set_of('i1', 'i5'),
  'at 22:00 on Nov 20 in Baltimore (Nov 21 UTC) i2 is still not overdue');
select is(tests.ids_of('overdue_updates', p_now => '2026-11-21T17:00:00Z'), tests.set_of('i1', 'i2', 'i5'),
  'on Nov 21 it is');
select is(tests.ids_of('followups_overdue', p_now => '2026-11-21T04:30:00Z'), tests.set_of('t1', 't3', 't4', 't7', 't8'),
  'a task due Nov 20 is not overdue at 23:30 that night');
select is(tests.ids_of('followups_overdue', p_now => '2026-11-21T05:30:00Z'), tests.set_of('t1', 't2', 't3', 't4', 't7', 't8'),
  'and is at 00:30 on Nov 21');
update public.settings set overdue_update_days = 7;
select is(tests.ids_of('overdue_updates'), tests.set_of('i1', 'i2', 'i5'), 'the overdue setting applies at once');
update public.settings set overdue_update_days = 14;

-- Committee -----------------------------------------------------------------------------------
select is(tests.ids_of('initiatives_total', tests.f('committee', 'committee:aa')), tests.set_of('i1', 'i6', 'i9', 'i12'),
  'committee AA: initiatives of its category');
select is(tests.ids_of('initiatives_in_progress', tests.f('committee', 'committee:aa')), tests.set_of('i1', 'i12'),
  'AA in progress');
select is(tests.ids_of('initiatives_completed', tests.f('committee', 'committee:aa')), tests.set_of('i6'), 'AA completed');
select is(tests.ids_of('initiatives_discontinued', tests.f('committee', 'committee:aa')), tests.set_of('i9'),
  'AA discontinued');
select is(tests.ids_of('overdue_updates', tests.f('committee', 'committee:aa')), tests.set_of('i1'), 'AA overdue updates');
select is(tests.ids_of('unowned', tests.f('committee', 'committee:aa')), '{}'::uuid[], 'AA has no unowned initiatives');
select is(tests.ids_of('communications_active', tests.f('committee', 'committee:aa')), tests.set_of('c1', 'c2'),
  'AA communications: linked to an AA initiative (c1) or by a member affiliated at the time (c2)');
select is(tests.ids_of('communications_pending', tests.f('committee', 'committee:aa')), tests.set_of('c1'), 'AA pending');
select is(tests.ids_of('followups_overdue', tests.f('committee', 'committee:aa')), tests.set_of('t4', 't7', 't8'),
  'AA follow-ups: linked initiative (t4), linked communication (t7), or an owner in the committee (t8)');
select is(tests.ids_of('initiatives_total', tests.f('committee', 'committee:ss')), tests.set_of('i1', 'i2', 'i3'),
  'committee SS: by category, lead committee and supporting committee');
select is(tests.ids_of('unowned', tests.f('committee', 'committee:ss')), tests.set_of('i3'),
  'a committee-owned initiative is not unowned');
select is(tests.ids_of('roadblocks', tests.f('committee', 'committee:ss')), tests.set_of('i3'), 'SS roadblocks');
select is(tests.ids_of('communications_active', tests.f('committee', 'committee:ss')), tests.set_of('c1'),
  'SS communications');
select is(tests.ids_of('followups_overdue', tests.f('committee', 'committee:ss')), tests.set_of('t4', 't7'),
  'SS follow-ups');
select is(tests.ids_of('initiatives_total', tests.f('committee', 'committee:aa', 'committee:ss')),
  tests.set_of('i1', 'i2', 'i3', 'i6', 'i9', 'i12'), 'two committees: either one');

-- Member ----------------------------------------------------------------------------------------
select is(tests.ids_of('initiatives_total', tests.f('member', 'member:senator')),
  tests.set_of('i1', 'i4', 'i5', 'i6', 'i9'), 'member: a lead or a supporter');
select is(tests.ids_of('initiatives_total', tests.f('member', 'member:other')), tests.set_of('i2', 'i4', 'i8'),
  'or the originator (i2)');
select is(tests.ids_of('overdue_updates', tests.f('member', 'member:senator')), tests.set_of('i1', 'i5'),
  'the Senator''s overdue updates');
select is(tests.ids_of('unowned', tests.f('member', 'member:senator')), tests.set_of('i5'),
  'supporting an unowned initiative');
select is(tests.ids_of('blockers_open', tests.f('member', 'member:senator')), tests.set_of('b1', 'b2'),
  'the Senator''s blockers');
select is(tests.ids_of('communications_active', tests.f('member', 'member:senator')), tests.set_of('c1', 'c2'),
  'communications: responsible (c1) or participant (c2)');
select is(tests.ids_of('communications_active', tests.f('member', 'member:other')), tests.set_of('c4', 'c5'),
  'another member''s active communications');
select is(tests.ids_of('followups_overdue', tests.f('member', 'member:senator')), tests.set_of('t1'),
  'follow-ups: the owner');

-- Status and outcome (initiatives only) ----------------------------------------------------------
select is(tests.ids_of('initiatives_total', tests.f('status', 'status:active')), tests.set_of('i1', 'i2', 'i12'),
  'status filter');
select is(tests.ids_of('overdue_updates', tests.f('status', 'status:active')), tests.set_of('i1'),
  'status filter on overdue updates');
select is(tests.ids_of('initiatives_completed', tests.f('status', 'status:active')), '{}'::uuid[],
  'no completed initiatives among In Progress ones');
select is(tests.value_of('communications_active', tests.f('status', 'status:active')), 4::numeric,
  'the status filter does not apply to communications');
select is(tests.value_of('followups_overdue', tests.f('outcome', 'outcome:success')), 5::numeric,
  'nor the outcome filter to tasks');
select is(tests.ids_of('initiatives_completed', tests.f('outcome', 'outcome:success')), tests.set_of('i6', 'i8'),
  'outcome filter');
select is(tests.value_of('avg_days_to_close', tests.f('outcome', 'outcome:success')), 72.5::numeric,
  'average time to close for one outcome');
select is(tests.ids_of('initiatives_completed', tests.f('outcome', 'outcome:useful')), '{}'::uuid[],
  'an abandoned initiative with a useful outcome is not completed');
select is(tests.ids_of('initiatives_discontinued', tests.f('outcome', 'outcome:useful')), tests.set_of('i9'),
  'it is discontinued');

-- Department and stakeholder -------------------------------------------------------------------
select is(tests.ids_of('initiatives_total', tests.f('department', 'dep_1')), tests.set_of('i1'),
  'department: linked to a communication of the department');
select is(tests.ids_of('communications_active', tests.f('department', 'dep_1')), tests.set_of('c1', 'c4', 'c5'),
  'department communications');
select is(tests.ids_of('followups_overdue', tests.f('department', 'dep_1')), tests.set_of('t4', 't7'),
  'department follow-ups: through the linked initiative or communication');
select is(tests.ids_of('initiatives_total', tests.f('contact', 'con_2')), tests.set_of('i4'), 'stakeholder: linked contact');
select is(tests.ids_of('roadblocks', tests.f('contact', 'con_2')), tests.set_of('i4'), 'stakeholder roadblocks');
select is(tests.ids_of('communications_active', tests.f('contact', 'con_2')), tests.set_of('c2'),
  'stakeholder communications');
select is(tests.ids_of('communications_pending', tests.f('contact', 'con_2')), '{}'::uuid[],
  'c2 has had its response');
select is(tests.ids_of('followups_overdue', tests.f('contact', 'con_2')), '{}'::uuid[], 'no stakeholder follow-ups');
select is(tests.ids_of('initiatives_total', tests.term() || jsonb_build_object(
    'committee', jsonb_build_array(tests.id('committee:aa')), 'member', jsonb_build_array(tests.id('member:senator')))),
  tests.set_of('i1', 'i6', 'i9'), 'dimensions combine with AND');

-- A custom period -------------------------------------------------------------------------------
select is(tests.ids_of('initiatives_total', '{"from": "2026-08-01", "to": "2026-08-31"}'),
  tests.set_of('i1', 'i6', 'i7', 'i8'), 'August: created by Aug 31 local, not closed before Aug 1');
select is(tests.ids_of('initiatives_completed', '{"from": "2026-08-01", "to": "2026-08-31"}'),
  tests.set_of('i7', 'i8'), 'August completions (i7 on Aug 23, i8 on Aug 24 local)');
select is(tests.ids_of('blockers_open', '{"from": "2026-08-01", "to": "2026-08-31"}'), '{}',
  'a blocker left on a completed initiative does not count, even in its own period (D13)');
select is(tests.ids_of('communications_active', '{"from": "2026-08-01", "to": "2026-08-31"}'), tests.set_of('c4'),
  'communications open by Aug 31');
select is(tests.ids_of('followups_overdue', '{"from": "2026-08-01", "to": "2026-08-31"}'), '{}'::uuid[],
  'follow-ups created after the period are left out');
select is(tests.ids_of('initiatives_total', '{"from": "2026-12-19", "to": "2026-12-31"}'),
  tests.set_of('i1', 'i2', 'i3', 'i4', 'i5', 'i12'), 'a later period: only the still-open initiatives');
select is(tests.ids_of('communications_active', '{"from": "2026-12-19", "to": "2026-12-31"}'),
  tests.set_of('c1', 'c2', 'c4', 'c5', 'c6'), 'c6 (Dec 19 local) is active from Dec 19');

-- Custom field filters, per entity ----------------------------------------------------------------
update public.initiatives set custom_fields = '{"flag": true}' where id = tests.id('i1');
update public.communications set custom_fields = '{"flag": true}' where id = tests.id('c1');
select is((select ids from tests.metric('leadership', 'initiatives_total', tests.term(), tests.now(),
    '{"initiative": {"flag": {"op": "is", "value": true}}}')), tests.set_of('i1'),
  'an initiative custom field filter narrows initiative metrics');
select is((select value from tests.metric('leadership', 'communications_active', tests.term(), tests.now(),
    '{"initiative": {"flag": {"op": "is", "value": true}}}')), 4::numeric, 'and not communications');
select is((select ids from tests.metric('leadership', 'communications_active', tests.term(), tests.now(),
    '{"communication": {"flag": {"op": "is", "value": true}}}')), tests.set_of('c1'),
  'a communication custom field filter narrows communication metrics');

-- Defaults --------------------------------------------------------------------------------------
select ok((select count(*) from tests.metric('leadership', 'initiatives_total', '{}')) = 1,
  'a single key returns a single row');
select is(
  (select array_agg(m.key || ':' || m.value order by m.key, m.group_key) from public.metrics('{}', '{}', null, tests.now()) m),
  (select array_agg(m.key || ':' || m.value order by m.key, m.group_key)
     from public.default_period() d,
          public.metrics(jsonb_build_object('from', d.period_from, 'to', d.period_to), '{}', null, tests.now()) m),
  'with no period, metrics use the default period');

-- Distributions and organization groups -----------------------------------------------------------
select is(tests.groups('kind_distribution'), '{"active": 3, "attention": 1, "proposed": 2, "done": 2, "discontinued": 1}'::jsonb,
  'status kinds of the initiatives in the term');
select is(tests.groups('status_distribution'), jsonb_build_object(
    tests.id('status:active'), 3, tests.id('status:attention'), 1, tests.id('status:proposed'), 2,
    tests.id('status:done'), 2, tests.id('status:abandoned'), 1),
  'statuses of the initiatives in the term');
select is(tests.groups('outcome_distribution'), jsonb_build_object(tests.id('outcome:success'), 2, tests.id('outcome:useful'), 1),
  'outcomes of the initiatives closed in the term');
select is(tests.groups('closed_by_kind'), '{"done": 2, "discontinued": 1}'::jsonb, 'closed in the term by kind');
select is(tests.groups('avg_days_to_close_by_kind'), '{"done": 72.5, "discontinued": 52.0}'::jsonb,
  'average time to close by kind');
select is(tests.groups('by_committee'), jsonb_build_object(tests.id('committee:aa'), 4, tests.id('committee:ss'), 3),
  'by committee: an initiative counts under each committee it belongs to');
select is(tests.groups('by_category'), jsonb_build_object(tests.id('category:aa'), 4, tests.id('category:ss'), 1,
    tests.id('category:other'), 4), 'by policy area');

-- Every card equals its list, for every filter, for every actor --------------------------------------
select is(tests.card_problems(a.actor, x.f), '{}'::text[], 'cards equal their lists: ' || a.actor || ', ' || x.label)
from (values ('leadership'), ('viewer'), ('senator')) a(actor),
     (values ('term', tests.term()),
             ('default period', '{}'::jsonb),
             ('committee AA', tests.f('committee', 'committee:aa')),
             ('committee SS', tests.f('committee', 'committee:ss')),
             ('member', tests.f('member', 'member:senator')),
             ('status', tests.f('status', 'status:active', 'status:attention')),
             ('outcome', tests.f('outcome', 'outcome:success')),
             ('department', tests.f('department', 'dep_1')),
             ('stakeholder', tests.f('contact', 'con_2')),
             ('August', '{"from": "2026-08-01", "to": "2026-08-31"}'::jsonb),
             ('combined', tests.f('committee', 'committee:aa') || tests.f('member', 'member:senator'))) x(label, f);
select is(tests.report_problems('leadership'), '{}'::text[], 'report counts equal their id lists (Leadership)');
select is(tests.report_problems('viewer'), '{}'::text[], 'and for a Viewer');

-- Row security ------------------------------------------------------------------------------------
select is(tests.ids_of('followups_overdue', p_actor => 'viewer'), tests.set_of('t4', 't7'),
  'a Viewer counts only the follow-ups they may read (linked ones), not others'' standalone tasks');
select is(tests.ids_of('followups_overdue', p_actor => 'senator'), tests.set_of('t1', 't4', 't7'),
  'a Senator also counts their own');
select is(tests.ids_of('followups_overdue_escalated', p_actor => 'viewer'), '{}'::uuid[],
  'escalation marks follow reminder_log visibility');
select is(tests.unreadable_ids('viewer'), 0::bigint, 'a Viewer is never given an id they cannot read');
select is(tests.unreadable_ids('senator'), 0::bigint, 'nor a Senator');
select is(tests.value_of('initiatives_total', p_actor => 'nopos'), 0::numeric,
  'a member without positions counts no initiatives');
select is(tests.value_of('communications_active', p_actor => 'nopos'), 0::numeric, 'nor communications');

-- Previous period and dashboard cards ------------------------------------------------------------------
select is((select row(p.period_from, p.period_to)::text from public.previous_period('2026-08-24', '2026-12-18') p),
  '(2026-01-20,2026-05-15)', 'the previous period of a term is the previous term');
select is((select row(p.period_from, p.period_to)::text from public.previous_period('2026-01-20', '2026-05-15') p),
  row(date '2026-01-19' - 115, date '2026-01-19')::text, 'with no earlier term, the same number of days before');
select is((select row(p.period_from, p.period_to)::text from public.previous_period('2026-09-01', '2026-09-30') p),
  '(2026-08-02,2026-08-31)', 'a custom range: the same length ending the day before');
select throws_ok($$select * from public.previous_period('2026-09-30', '2026-09-01')$$, '22023', null,
  'a range that ends before it starts is refused');

create temp table cards on commit drop as
  select * from public.dashboard_cards(tests.term(), '{}', tests.now());
select is((select array_agg(key order by ordinality) from (select key, row_number() over () as ordinality from cards) c),
  array['initiatives_total', 'initiatives_in_progress', 'initiatives_completed', 'roadblocks', 'overdue_updates',
        'communications_active', 'communications_pending', 'followups_overdue'],
  'the seven cards, plus pending responses, in order');
select is((select array_agg(c.key || ':' || c.value order by c.key) from cards c),
  (select array_agg(m.key || ':' || m.value order by m.key) from public.metrics(tests.term(), '{}',
     array['initiatives_total', 'initiatives_in_progress', 'initiatives_completed', 'roadblocks', 'overdue_updates',
           'communications_active', 'communications_pending', 'followups_overdue'], tests.now()) m),
  'card values are the metrics');
select is((select row(previous_from, previous_to)::text from cards limit 1), '(2026-01-20,2026-05-15)',
  'compared with the previous term');
select is((select previous_value from cards where key = 'initiatives_total'), 0::numeric,
  'no initiatives were active in Spring');
select is((select previous_value from cards where key = 'communications_active'), 1::numeric,
  'one communication (c4) was open by May 15');
select is((select previous_value from public.dashboard_cards('{"from": "2026-09-01", "to": "2026-09-30"}', '{}', tests.now())
  where key = 'initiatives_total'), 4::numeric, 'August, as the previous period of September');

-- Senator report (the Senator, the term, Nov 20) ---------------------------------------------------------
select is(tests.senator('led'), tests.set_of('i1', 'i6'), 'Senator report: led');
select is(tests.senator('supported'), tests.set_of('i4', 'i5', 'i9'), 'supported, kept separate');
select is(tests.senator('workload_led'), tests.set_of('i1'), 'current workload: open initiatives led');
select is(tests.senator('workload_supported'), tests.set_of('i4', 'i5'), 'open initiatives supported');
select is(tests.senator('workload_tasks'), tests.set_of('t1', 't2'), 'open tasks owned');
select is(tests.senator('tasks_outstanding'), tests.set_of('t1', 't2'), 'outstanding tasks');
select is(tests.senator('completed'), tests.set_of('i6'), 'completed with outcomes');
select is(tests.senator('discontinued'), tests.set_of('i9'), 'discontinued with reasons');
select is(tests.senator('communications_logged'), tests.set_of('c1'), 'communications logged');
select is(tests.senator('communications_participated'), tests.set_of('c2'), 'participations, listed separately');
select is(tests.senator('followups_completed'), tests.set_of('t10'), 'follow-ups completed in the term');
select is(tests.senator('progress_updates'), tests.set_of('pu1'), 'progress updates in the term (not May''s)');
select is(tests.senator('collaborations'), tests.set_of('i1', 'i4'),
  'collaborations: two or more owners, members or committees');
select is(tests.senator('collaboration_updates', tests.id('i1')::text), tests.set_of('pu1'), 'the Senator''s updates on i1');
select is(tests.senator('collaboration_communications', tests.id('i1')::text), tests.set_of('c1'),
  'communications they were responsible for that link to i1');
select is(tests.senator('collaboration_tasks', tests.id('i1')::text), tests.set_of('t10'), 'tasks they completed on i1');
select is(tests.senator('collaboration_updates', tests.id('i4')::text), '{}'::uuid[],
  'a collaboration with no contributions yet still has its row');
select is(tests.senator('workload_tasks', p_actor => 'viewer'), '{}'::uuid[],
  'a Viewer does not see a Senator''s standalone tasks in the report');
select throws_ok($$select * from public.senator_report_metrics(null)$$, '22023', null, 'a member is required');

-- Committee report (Academic Affairs, the term, Nov 20) ---------------------------------------------------
select is((select ids from tests.committee('active')), tests.set_of('i1', 'i12'), 'committee report: active');
select is((select ids from tests.committee('completed')), tests.set_of('i6'), 'completed');
select is((select ids from tests.committee('workload_led', tests.id('member:committee_lead')::text)), tests.set_of('i12'),
  'workload of the current chair: led');
select is((select ids from tests.committee('workload_supported', tests.id('member:committee_lead')::text)), '{}'::uuid[],
  'supported');
select is((select ids from tests.committee('workload_tasks', tests.id('member:committee_lead')::text)), tests.set_of('t8'),
  'open tasks');
select is((select count(*) from private.committee_report_core(tests.id('committee:aa'), tests.term(), tests.now())
  where key = 'workload_led'), 1::bigint, 'only current members of the committee are listed');
select is((select ids from tests.committee('outstanding')), tests.set_of('t4'), 'outstanding actions on its initiatives');
select is((select ids from tests.committee('cross_committee')), tests.set_of('i1'), 'cross-committee collaborations');
select is((select ids from tests.committee('communications')), tests.set_of('c1', 'c2'), 'its communications in the term');
select is((select ids from tests.committee('goals_total')), tests.set_of('i1', 'i6', 'i9', 'i12'),
  'goals: its initiatives due in the term');
select is((select ids from tests.committee('goals_on_track')), tests.set_of('i12'), 'on track');
select is((select ids from tests.committee('goals_at_risk')), tests.set_of('i1'), 'at risk: an overdue update');
select is((select value from tests.committee('goals_progress')), 0.3333::numeric,
  'progress = done / (total - discontinued)');
select is((select ids from tests.committee('roadblocks_none_check')), null::uuid[], 'unknown keys return nothing');
select throws_ok($$select * from public.committee_report_metrics(null)$$, '22023', null, 'a committee is required');

-- filter_tasks on its own ---------------------------------------------------------------------------------
select is(array(select t.id from public.filter_tasks(tests.term(), '{"status": ["done"]}') t order by 1),
  tests.set_of('t5', 't10'), 'filter_tasks: by status');
select is(array(select t.id from public.filter_tasks('{"from": "2026-11-03", "to": "2026-12-18"}', '{"status": ["done"]}') t
  order by 1), '{}'::uuid[], 'tasks closed before the period are left out');
select is(array(select t.id from public.filter_tasks(tests.term(), '{"due_from": "2026-11-15", "due_to": "2026-11-19"}') t
  order by 1), tests.set_of('t1', 't8'), 'by due date range');

select * from finish();
rollback;
