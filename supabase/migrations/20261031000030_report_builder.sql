-- =====================================================================================
-- Task 7.2: the custom report builder's compiler (ARCHITECTURE.md section 8, "Task 7.2 as
-- built").
--
-- The browser sends a report definition: a JSON object of whitelisted names (record type,
-- fields, measures, operators, groupings, sort, limit) and plain values. It never sends SQL.
-- The app validates it with Zod (src/lib/schemas/report-definition.ts); this file validates
-- it again, because it is the boundary that matters, and compiles it:
--
--   1. private.report_catalog(): every field of every record type, as fixed SQL
--      fragments written here. A definition can only name these (or cf.<key> for a custom
--      field that exists in custom_field_defs for that record type).
--   2. private.report_field(entity, field): one field's fragments, or null when the
--      definition names something that does not exist.
--   3. private.report_compile(definition): validates every part of the definition and
--      builds one SELECT from the catalog's fragments with format(%I/%L/%s of integers).
--      Values in the definition never enter the SQL text: conditions read them from the
--      definition itself at run time ($1 -> 'where' -> <index> -> 'value').
--   4. private.report_execute(definition, now): resolves the period, the rows (through the
--      shared filter RPCs filter_initiatives / filter_communications / filter_tasks, so a
--      report row is exactly a row of the matching list), and runs the compiled statement.
--   5. public.run_report(definition, now): the Reports tab gate (reports_tab, D4; anyone
--      else gets 42501), then report_execute.
--
-- Everything is security invoker: row security decides which records exist for the
-- caller, so no report returns a record, or counts one, that the caller cannot read through
-- the ordinary lists. Hard limits: at most 500 rows (or groups), 20 columns, 6 measures, 2
-- groupings with at most one that expands a list (committees, multi-select), 10 conditions,
-- 3 sort keys, a 20,000-character definition. The only joins are the catalog's own
-- correlated subqueries on the row (no cross joins). The `authenticated` role's
-- statement_timeout (8 s on Supabase) bounds the run; supabase/tests/52 checks it is set.
-- Personal notebook entries are not a record type and no fragment reads them.
-- =====================================================================================


create type private.report_field_def as (
  kind text,         -- text, number, date, boolean, option, member, enum, count, multi
  value_sql text,    -- the value (count: a uuid[] of the records counted)
  key_sql text,      -- option and member: the id behind the label
  ids_table text,    -- count: the table the counted ids belong to
  explode_sql text,  -- multi: a subquery of (k, v) pairs for the row
  choices text[]     -- enum and custom select fields: the allowed values
);


-- -------------------------------------------------------------------------------------
-- 1. The catalog. `r` is the row of the record type's table. Parameters available to
-- every fragment: $2 period start, $3 period end, $4 today (SGA's time zone), $5 days
-- until an update is overdue (settings), $7 initiatives in the period, $8 initiatives of
-- any date, $9 communications in the period, $10 open tasks, $11 tasks done in the period
-- (all matching the filters other than the row dimension; members, committees and
-- departments only), $12 those filters with the period, $13 the clock.
-- -------------------------------------------------------------------------------------

create function private.report_catalog()
returns table (entity text, field text, kind text, value_sql text, key_sql text,
               ids_table text, explode_sql text, choices text[])
language sql immutable
set search_path = ''
as $$
  select * from (values
    -- Initiatives ---------------------------------------------------------------------
    ('initiatives', 'ref', 'text', $e$r.ref$e$, null, null, null, null::text[]),
    ('initiatives', 'title', 'text', $e$r.title$e$, null, null, null, null),
    ('initiatives', 'status', 'option',
      $e$(select s.label from public.initiative_statuses s where s.id = r.status_id)$e$,
      $e$r.status_id::text$e$, null, null, null),
    ('initiatives', 'status_kind', 'enum',
      $e$(select s.kind::text from public.initiative_statuses s where s.id = r.status_id)$e$, null, null, null,
      array['proposed', 'planned', 'active', 'attention', 'paused', 'done', 'discontinued']),
    ('initiatives', 'category', 'option',
      $e$(select c.label from public.categories c where c.id = r.category_id)$e$,
      $e$r.category_id::text$e$, null, null, null),
    ('initiatives', 'outcome', 'option',
      $e$(select o.label from public.outcomes o where o.id = r.outcome_id)$e$,
      $e$r.outcome_id::text$e$, null, null, null),
    ('initiatives', 'originator', 'member',
      $e$(select m.display_name from public.members m where m.id = r.originating_member_id)$e$,
      $e$r.originating_member_id::text$e$, null, null, null),
    ('initiatives', 'leads', 'text',
      $e$(select string_agg(coalesce(m.display_name, c.name), ', ' order by coalesce(m.display_name, c.name))
          from public.initiative_owners o
          left join public.members m on m.id = o.member_id
          left join public.committees c on c.id = o.committee_id
          where o.initiative_id = r.id and o.role = 'lead')$e$, null, null, null, null),
    ('initiatives', 'supporters', 'text',
      $e$(select string_agg(coalesce(m.display_name, c.name), ', ' order by coalesce(m.display_name, c.name))
          from public.initiative_owners o
          left join public.members m on m.id = o.member_id
          left join public.committees c on c.id = o.committee_id
          where o.initiative_id = r.id and o.role = 'supporter')$e$, null, null, null, null),
    ('initiatives', 'committee', 'multi',
      $e$(select string_agg(c.name, ', ' order by c.name) from public.committees c
          where c.id in (select ic.committee_id from public.initiative_committees ic where ic.initiative_id = r.id))$e$,
      null, null,
      $e$select distinct ic.committee_id::text as k, c.name as v
         from public.initiative_committees ic join public.committees c on c.id = ic.committee_id
         where ic.initiative_id = r.id$e$, null),
    ('initiatives', 'start_date', 'date', $e$r.start_date$e$, null, null, null, null),
    ('initiatives', 'target_date', 'date', $e$r.target_date$e$, null, null, null, null),
    ('initiatives', 'created_on', 'date', $e$private.local_date(r.created_at)$e$, null, null, null, null),
    ('initiatives', 'closed_on', 'date', $e$private.local_date(r.closed_at)$e$, null, null, null, null),
    ('initiatives', 'last_update_on', 'date', $e$private.local_date(r.last_update_at)$e$, null, null, null, null),
    ('initiatives', 'days_to_close', 'number',
      $e$(case when r.closed_at is not null
          then private.local_date(r.closed_at) - coalesce(r.start_date, private.local_date(r.created_at)) end)$e$,
      null, null, null, null),
    ('initiatives', 'days_since_update', 'number', $e$($4 - private.local_date(r.last_update_at))$e$,
      null, null, null, null),
    ('initiatives', 'is_open', 'boolean',
      $e$(select s.kind not in ('done', 'discontinued') from public.initiative_statuses s where s.id = r.status_id)$e$,
      null, null, null, null),
    ('initiatives', 'overdue_update', 'boolean',
      $e$(select s.kind not in ('done', 'discontinued') and private.local_date(r.last_update_at) + $5 <= $4
          from public.initiative_statuses s where s.id = r.status_id)$e$, null, null, null, null),
    ('initiatives', 'created_in_period', 'boolean',
      $e$(private.local_date(r.created_at) between $2 and $3)$e$, null, null, null, null),
    ('initiatives', 'closed_in_period', 'boolean',
      $e$coalesce(private.local_date(r.closed_at) between $2 and $3, false)$e$, null, null, null, null),
    ('initiatives', 'open_blockers', 'count',
      $e$array(select b.id from public.blockers b where b.initiative_id = r.id and b.resolved_at is null order by b.id)$e$,
      null, 'blockers', null, null),
    ('initiatives', 'updates_in_period', 'count',
      $e$array(select pu.id from public.progress_updates pu
               where pu.initiative_id = r.id and private.local_date(pu.created_at) between $2 and $3 order by pu.id)$e$,
      null, 'progress_updates', null, null),
    ('initiatives', 'open_tasks', 'count',
      $e$array(select t.id from public.tasks t where t.initiative_id = r.id and t.status = 'open' order by t.id)$e$,
      null, 'tasks', null, null),

    -- Communications ------------------------------------------------------------------
    ('communications', 'ref', 'text', $e$r.ref$e$, null, null, null, null),
    ('communications', 'subject', 'text', $e$r.subject$e$, null, null, null, null),
    ('communications', 'occurred_on', 'date', $e$private.local_date(r.occurred_at)$e$, null, null, null, null),
    ('communications', 'responsible', 'member',
      $e$(select m.display_name from public.members m where m.id = r.responsible_member_id)$e$,
      $e$r.responsible_member_id::text$e$, null, null, null),
    ('communications', 'contact', 'option',
      $e$(select ct.full_name from public.contacts ct where ct.id = r.contact_id)$e$,
      $e$r.contact_id::text$e$, null, null, null),
    ('communications', 'department', 'option',
      $e$(select d.name from public.departments d where d.id = r.department_id)$e$,
      $e$r.department_id::text$e$, null, null, null),
    ('communications', 'channel', 'option',
      $e$(select ch.label from public.communication_channels ch where ch.id = r.channel_id)$e$,
      $e$r.channel_id::text$e$, null, null, null),
    ('communications', 'status', 'option',
      $e$(select s.label from public.communication_statuses s where s.id = r.status_id)$e$,
      $e$r.status_id::text$e$, null, null, null),
    ('communications', 'status_kind', 'enum',
      $e$(select s.kind::text from public.communication_statuses s where s.id = r.status_id)$e$, null, null, null,
      array['awaiting_response', 'responded', 'follow_up', 'closed']),
    ('communications', 'is_open', 'boolean',
      $e$(select s.kind <> 'closed' from public.communication_statuses s where s.id = r.status_id)$e$,
      null, null, null, null),
    ('communications', 'closed_on', 'date', $e$private.local_date(r.closed_at)$e$, null, null, null, null),
    ('communications', 'responses', 'count',
      $e$array(select x.id from public.communication_responses x where x.communication_id = r.id order by x.id)$e$,
      null, 'communication_responses', null, null),
    ('communications', 'open_commitments', 'count',
      $e$array(select x.id from public.communication_commitments x
               where x.communication_id = r.id and x.status = 'open' order by x.id)$e$,
      null, 'communication_commitments', null, null),
    ('communications', 'open_follow_ups', 'count',
      $e$array(select t.id from public.tasks t where t.communication_id = r.id and t.status = 'open' order by t.id)$e$,
      null, 'tasks', null, null),

    -- Tasks and follow-ups ------------------------------------------------------------
    ('tasks', 'ref', 'text', $e$r.ref$e$, null, null, null, null),
    ('tasks', 'title', 'text', $e$r.title$e$, null, null, null, null),
    ('tasks', 'owner', 'member',
      $e$(select m.display_name from public.members m where m.id = r.owner_id)$e$,
      $e$r.owner_id::text$e$, null, null, null),
    ('tasks', 'due_date', 'date', $e$r.due_date$e$, null, null, null, null),
    ('tasks', 'status', 'enum', $e$r.status::text$e$, null, null, null, array['open', 'done', 'cancelled']),
    ('tasks', 'is_overdue', 'boolean', $e$(r.status = 'open' and r.due_date < $4)$e$, null, null, null, null),
    ('tasks', 'days_overdue', 'number',
      $e$(case when r.status = 'open' and r.due_date < $4 then $4 - r.due_date end)$e$, null, null, null, null),
    ('tasks', 'created_on', 'date', $e$private.local_date(r.created_at)$e$, null, null, null, null),
    ('tasks', 'closed_on', 'date', $e$private.local_date(r.closed_at)$e$, null, null, null, null),
    ('tasks', 'closed_in_period', 'boolean',
      $e$coalesce(private.local_date(r.closed_at) between $2 and $3, false)$e$, null, null, null, null),
    ('tasks', 'initiative', 'option',
      $e$(select i.ref from public.initiatives i where i.id = r.initiative_id)$e$,
      $e$r.initiative_id::text$e$, null, null, null),
    ('tasks', 'communication', 'option',
      $e$(select c.ref from public.communications c where c.id = r.communication_id)$e$,
      $e$r.communication_id::text$e$, null, null, null),

    -- Members (Senators and everyone else) --------------------------------------------
    -- The counts are the Senator report's (section 8), with the member filter replaced by
    -- the row: led and supported in the period, workload now, closed in the period.
    ('members', 'name', 'text', $e$r.display_name$e$, null, null, null, null),
    ('members', 'status', 'enum', $e$r.status::text$e$, null, null, null, array['invited', 'active', 'deactivated']),
    ('members', 'positions', 'text',
      $e$(select string_agg(d.label, ', ' order by d.label) from public.member_position_details d
          where d.member_id = r.id and d.is_current)$e$, null, null, null, null),
    ('members', 'committees', 'multi',
      $e$(select string_agg(c.name, ', ' order by c.name) from public.committees c
          where c.id in (select ma.committee_id from public.member_affiliations ma
                         where ma.member_id = r.id and ma.starts_at <= $13 and (ma.ends_at is null or ma.ends_at > $13)))$e$,
      null, null,
      $e$select distinct ma.committee_id::text as k, c.name as v
         from public.member_affiliations ma join public.committees c on c.id = ma.committee_id
         where ma.member_id = r.id and ma.starts_at <= $13 and (ma.ends_at is null or ma.ends_at > $13)$e$, null),
    ('members', 'initiatives_led', 'count',
      $e$array(select o.initiative_id from public.initiative_owners o
               where o.member_id = r.id and o.role = 'lead' and o.initiative_id = any ($7) order by 1)$e$,
      null, 'initiatives', null, null),
    ('members', 'initiatives_supported', 'count',
      $e$array(select o.initiative_id from public.initiative_owners o
               where o.member_id = r.id and o.role = 'supporter' and o.initiative_id = any ($7) order by 1)$e$,
      null, 'initiatives', null, null),
    ('members', 'open_led', 'count',
      $e$array(select o.initiative_id from public.initiative_owners o
               join public.initiatives i on i.id = o.initiative_id
               join public.initiative_statuses s on s.id = i.status_id and s.kind not in ('done', 'discontinued')
               where o.member_id = r.id and o.role = 'lead' and o.initiative_id = any ($8) order by 1)$e$,
      null, 'initiatives', null, null),
    ('members', 'open_supported', 'count',
      $e$array(select o.initiative_id from public.initiative_owners o
               join public.initiatives i on i.id = o.initiative_id
               join public.initiative_statuses s on s.id = i.status_id and s.kind not in ('done', 'discontinued')
               where o.member_id = r.id and o.role = 'supporter' and o.initiative_id = any ($8) order by 1)$e$,
      null, 'initiatives', null, null),
    ('members', 'completed', 'count',
      $e$array(select i.id from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
               where i.id = any ($7) and s.kind = 'done' and private.local_date(i.closed_at) between $2 and $3
                 and exists (select 1 from public.initiative_owners o where o.initiative_id = i.id and o.member_id = r.id)
               order by i.id)$e$,
      null, 'initiatives', null, null),
    ('members', 'discontinued', 'count',
      $e$array(select i.id from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
               where i.id = any ($7) and s.kind = 'discontinued' and private.local_date(i.closed_at) between $2 and $3
                 and exists (select 1 from public.initiative_owners o where o.initiative_id = i.id and o.member_id = r.id)
               order by i.id)$e$,
      null, 'initiatives', null, null),
    ('members', 'open_tasks', 'count',
      $e$array(select t.id from public.tasks t where t.id = any ($10) and t.owner_id = r.id order by t.id)$e$,
      null, 'tasks', null, null),
    ('members', 'followups_completed', 'count',
      $e$array(select t.id from public.tasks t
               where t.id = any ($11) and t.owner_id = r.id and private.local_date(t.closed_at) between $2 and $3
               order by t.id)$e$,
      null, 'tasks', null, null),
    ('members', 'communications_logged', 'count',
      $e$array(select c.id from public.communications c
               where c.id = any ($9) and c.responsible_member_id = r.id order by c.id)$e$,
      null, 'communications', null, null),
    ('members', 'communications_participated', 'count',
      $e$array(select c.id from public.communications c
               where c.id = any ($9)
                 and exists (select 1 from public.communication_participants cp
                             where cp.communication_id = c.id and cp.member_id = r.id)
               order by c.id)$e$,
      null, 'communications', null, null),
    ('members', 'progress_updates', 'count',
      $e$array(select pu.id from public.progress_updates pu
               where pu.author_id = r.id and pu.initiative_id = any ($8)
                 and private.local_date(pu.created_at) between $2 and $3 order by pu.id)$e$,
      null, 'progress_updates', null, null),

    -- Committees -----------------------------------------------------------------------
    -- The counts are the committee report's (section 8), with the committee filter
    -- replaced by the row (initiative_committees).
    ('committees', 'name', 'text', $e$r.name$e$, null, null, null, null),
    ('committees', 'kind', 'enum', $e$r.kind::text$e$, null, null, null, array['standing', 'executive']),
    ('committees', 'is_archived', 'boolean', $e$r.is_archived$e$, null, null, null, null),
    ('committees', 'members', 'count',
      $e$array(select distinct ma.member_id from public.member_affiliations ma
               join public.members m on m.id = ma.member_id and m.status = 'active'
               where ma.committee_id = r.id and ma.starts_at <= $13 and (ma.ends_at is null or ma.ends_at > $13)
               order by 1)$e$,
      null, 'members', null, null),
    ('committees', 'initiatives', 'count',
      $e$array(select i.id from public.initiatives i
               where i.id = any ($7)
                 and exists (select 1 from public.initiative_committees ic where ic.initiative_id = i.id and ic.committee_id = r.id)
               order by i.id)$e$,
      null, 'initiatives', null, null),
    ('committees', 'active_initiatives', 'count',
      $e$array(select i.id from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
               where i.id = any ($7) and s.kind not in ('done', 'discontinued')
                 and exists (select 1 from public.initiative_committees ic where ic.initiative_id = i.id and ic.committee_id = r.id)
               order by i.id)$e$,
      null, 'initiatives', null, null),
    ('committees', 'completed_initiatives', 'count',
      $e$array(select i.id from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
               where i.id = any ($7) and s.kind = 'done' and private.local_date(i.closed_at) between $2 and $3
                 and exists (select 1 from public.initiative_committees ic where ic.initiative_id = i.id and ic.committee_id = r.id)
               order by i.id)$e$,
      null, 'initiatives', null, null),
    ('committees', 'discontinued_initiatives', 'count',
      $e$array(select i.id from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
               where i.id = any ($7) and s.kind = 'discontinued' and private.local_date(i.closed_at) between $2 and $3
                 and exists (select 1 from public.initiative_committees ic where ic.initiative_id = i.id and ic.committee_id = r.id)
               order by i.id)$e$,
      null, 'initiatives', null, null),
    ('committees', 'cross_committee', 'count',
      $e$array(select i.id from public.initiatives i
               where i.id = any ($7)
                 and exists (select 1 from public.initiative_committees ic where ic.initiative_id = i.id and ic.committee_id = r.id)
                 and exists (select 1 from public.initiative_committees ic where ic.initiative_id = i.id and ic.committee_id <> r.id)
               order by i.id)$e$,
      null, 'initiatives', null, null),
    ('committees', 'outstanding_tasks', 'count',
      $e$array(select t.id from public.tasks t
               where t.status = 'open' and t.initiative_id = any ($8)
                 and exists (select 1 from public.initiative_committees ic
                             where ic.initiative_id = t.initiative_id and ic.committee_id = r.id)
               order by t.id)$e$,
      null, 'tasks', null, null),
    ('committees', 'communications', 'count',
      $e$array(select x.id from public.filter_communications($12 || jsonb_build_object('committee', jsonb_build_array(r.id))) x
               order by x.id)$e$,
      null, 'communications', null, null),

    -- Departments, offices and organizations ------------------------------------------
    ('departments', 'ref', 'text', $e$r.ref$e$, null, null, null, null),
    ('departments', 'name', 'text', $e$r.name$e$, null, null, null, null),
    ('departments', 'kind', 'enum', $e$r.kind::text$e$, null, null, null,
      array['department', 'office', 'student_organization', 'external_organization', 'other']),
    ('departments', 'parent', 'option',
      $e$(select p.name from public.departments p where p.id = r.parent_id)$e$,
      $e$r.parent_id::text$e$, null, null, null),
    ('departments', 'is_archived', 'boolean', $e$r.is_archived$e$, null, null, null, null),
    ('departments', 'relationship_owners', 'text',
      $e$(select string_agg(distinct m.display_name, ', ') from public.relationship_owners ro
          join public.members m on m.id = ro.member_id
          where ro.department_id = r.id and ro.ended_at is null)$e$, null, null, null, null),
    ('departments', 'last_interaction_on', 'date',
      $e$(select private.local_date(a.last_interaction_at) from public.department_activity a where a.department_id = r.id)$e$,
      null, null, null, null),
    ('departments', 'contacts', 'count',
      $e$array(select c.id from public.contacts c where c.department_id = r.id and not c.is_archived order by c.id)$e$,
      null, 'contacts', null, null),
    ('departments', 'communications', 'count',
      $e$array(select x.id from public.filter_communications($12 || jsonb_build_object('department', jsonb_build_array(r.id))) x
               order by x.id)$e$,
      null, 'communications', null, null),
    ('departments', 'initiatives', 'count',
      $e$array(select x.id from public.filter_initiatives($12 || jsonb_build_object('department', jsonb_build_array(r.id))) x
               order by x.id)$e$,
      null, 'initiatives', null, null)
  ) c(entity, field, kind, value_sql, key_sql, ids_table, explode_sql, choices)
$$;


-- -------------------------------------------------------------------------------------
-- 2. One field. Custom fields (cf.<key>) are built from their definition; the key must
-- match the key pattern and name an active field of the record type, and it reaches the
-- SQL only as a quoted literal (%L).
-- -------------------------------------------------------------------------------------

create function private.report_field(p_entity text, p_field text)
returns private.report_field_def
language plpgsql stable
set search_path = ''
as $$
declare
  v private.report_field_def;
  v_key text;
  v_cf_entity public.custom_field_entity;
  v_type public.custom_field_type;
  v_options jsonb;
  v_raw text;
begin
  if p_entity is null or p_field is null then
    return null;
  end if;
  if left(p_field, 3) = 'cf.' then
    v_key := substr(p_field, 4);
    if v_key !~ '^[a-z][a-z0-9_]{0,39}$' then
      return null;
    end if;
    v_cf_entity := case p_entity
      when 'initiatives' then 'initiative'
      when 'communications' then 'communication'
      when 'departments' then 'department'
    end::public.custom_field_entity;
    if v_cf_entity is null then
      return null;
    end if;
    select d.field_type, d.options into v_type, v_options
    from public.custom_field_defs d
    where d.entity = v_cf_entity and d.key = v_key and not d.is_archived;
    if v_type is null then
      return null;
    end if;
    v_raw := format('(r.custom_fields ->> %L)', v_key);
    case v_type
      when 'short_text', 'long_text', 'url' then
        v := row('text', v_raw, null, null, null, null);
      when 'number' then
        v := row('number', format('(case when jsonb_typeof(r.custom_fields -> %1$L) = %2$L then (r.custom_fields ->> %1$L)::numeric end)',
                                  v_key, 'number'), null, null, null, null);
      when 'date' then
        v := row('date', format('(case when (r.custom_fields ->> %1$L) ~ %2$L then (r.custom_fields ->> %1$L)::date end)',
                                v_key, '^\d{4}-\d{2}-\d{2}$'), null, null, null, null);
      when 'checkbox' then
        v := row('boolean', format('coalesce(r.custom_fields -> %L = %L::jsonb, false)', v_key, 'true'),
                 null, null, null, null);
      when 'single_select' then
        v := row('option', v_raw, v_raw, null, null,
                 array(select o ->> 'value' from jsonb_array_elements(v_options) o));
      when 'member' then
        v := row('member', format('(select m.display_name from public.members m where m.id::text = %s)', v_raw),
                 v_raw, null, null, null);
      when 'multi_select' then
        v := row('multi',
                 format('(select string_agg(e, %2$L order by e) from jsonb_array_elements_text(case when jsonb_typeof(r.custom_fields -> %1$L) = %3$L then r.custom_fields -> %1$L else %4$L::jsonb end) e)',
                        v_key, ', ', 'array', '[]'),
                 null, null,
                 format('select e as k, e as v from jsonb_array_elements_text(case when jsonb_typeof(r.custom_fields -> %1$L) = %2$L then r.custom_fields -> %1$L else %3$L::jsonb end) e',
                        v_key, 'array', '[]'),
                 array(select o ->> 'value' from jsonb_array_elements(v_options) o));
    end case;
    return v;
  end if;

  select c.kind, c.value_sql, c.key_sql, c.ids_table, c.explode_sql, c.choices
  into v.kind, v.value_sql, v.key_sql, v.ids_table, v.explode_sql, v.choices
  from private.report_catalog() c
  where c.entity = p_entity and c.field = p_field;
  if not found then
    return null;
  end if;
  return v;
end
$$;


-- -------------------------------------------------------------------------------------
-- Small checks. Messages are written for people; they never repeat the definition's text.
-- -------------------------------------------------------------------------------------

create function private.report_fail(p_message text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', p_message using errcode = '22023';
end
$$;

-- An object whose keys are all in p_allowed. (Checked step by step: a scalar never reaches
-- jsonb_object_keys.)
create function private.report_keys_ok(p jsonb, p_allowed text[])
returns boolean
language plpgsql immutable
set search_path = ''
as $$
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return false;
  end if;
  return not exists (select 1 from jsonb_object_keys(p) k where k <> all (p_allowed));
end
$$;

create function private.report_is_guid(p text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', false)
$$;

-- A real calendar day written YYYY-MM-DD, between 1900 and 2200.
create function private.report_is_date(p text)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}$' then
    return false;
  end if;
  return to_char(p::date, 'YYYY-MM-DD') = p and p::date between '1900-01-01' and '2200-12-31';
exception when others then
  return false;
end
$$;

-- A whole number in [p_min, p_max].
create function private.report_is_int(p jsonb, p_min integer, p_max integer)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  v numeric;
begin
  if p is null or jsonb_typeof(p) <> 'number' then
    return false;
  end if;
  v := (p #>> '{}')::numeric;
  return v = trunc(v) and v between p_min and p_max;
end
$$;

-- The shared filter contract (section 7): only its keys, dates as days, ids as uuids.
create function private.report_check_filters(p jsonb)
returns void
language plpgsql stable
set search_path = ''
as $$
declare
  v_key text;
  v_e jsonb;
begin
  if p is null then
    return;
  end if;
  if not private.report_keys_ok(p, array['from', 'to', 'committee', 'member', 'status', 'outcome',
                                           'department', 'contact']) then
    perform private.report_fail('The filters have a setting reports do not take.');
  end if;
  foreach v_key in array array['from', 'to'] loop
    if p ? v_key and (jsonb_typeof(p -> v_key) <> 'string' or not private.report_is_date(p ->> v_key)) then
      perform private.report_fail('A period date must be a calendar day.');
    end if;
  end loop;
  if p ? 'from' and p ? 'to' and (p ->> 'from')::date > (p ->> 'to')::date then
    perform private.report_fail('A period ends on or after its start.');
  end if;
  foreach v_key in array array['committee', 'member', 'status', 'outcome', 'department', 'contact'] loop
    if not p ? v_key then
      continue;
    end if;
    if jsonb_typeof(p -> v_key) <> 'array' or jsonb_array_length(p -> v_key) > 100 then
      perform private.report_fail('A filter is a list of at most 100 records.');
    end if;
    for v_e in select e from jsonb_array_elements(p -> v_key) e loop
      if jsonb_typeof(v_e) <> 'string' or not private.report_is_guid(v_e #>> '{}') then
        perform private.report_fail('A filter names a record that does not exist.');
      end if;
    end loop;
  end loop;
end
$$;

-- Custom field filters (section 7, public.custom_fields_match) for the report's records:
-- each key an active field of that record type, each condition the shape its type takes.
create function private.report_check_custom(p_entity text, p jsonb)
returns void
language plpgsql stable
set search_path = ''
as $$
declare
  v_key text;
  v_cond jsonb;
  v_type public.custom_field_type;
  v_cf_entity public.custom_field_entity;
  v_e jsonb;
  v_bound text;
begin
  if p is null or p = '{}'::jsonb then
    return;
  end if;
  if jsonb_typeof(p) <> 'object' or (select count(*) from jsonb_object_keys(p)) > 20 then
    perform private.report_fail('Custom field filters are a short list of fields.');
  end if;
  v_cf_entity := case p_entity
    when 'initiatives' then 'initiative'
    when 'communications' then 'communication'
    when 'departments' then 'department'
  end::public.custom_field_entity;
  for v_key, v_cond in select e.key, e.value from jsonb_each(p) e loop
    v_type := null;
    if v_key ~ '^[a-z][a-z0-9_]{0,39}$' and v_cf_entity is not null then
      select d.field_type into v_type from public.custom_field_defs d
      where d.entity = v_cf_entity and d.key = v_key and not d.is_archived;
    end if;
    if v_type is null then
      perform private.report_fail('A custom field filter names a field these records do not have.');
    end if;
    case
      when v_type in ('single_select', 'multi_select', 'member') then
        if not private.report_keys_ok(v_cond, array['op', 'values']) or v_cond ->> 'op' is distinct from 'any'
           or jsonb_typeof(v_cond -> 'values') <> 'array' or jsonb_array_length(v_cond -> 'values') > 100 then
          perform private.report_fail('A custom field filter is not one this field takes.');
        end if;
        for v_e in select e from jsonb_array_elements(v_cond -> 'values') e loop
          if jsonb_typeof(v_e) <> 'string' or length(v_e #>> '{}') > 100 then
            perform private.report_fail('A custom field filter is not one this field takes.');
          end if;
        end loop;
      when v_type in ('short_text', 'long_text', 'url') then
        if not private.report_keys_ok(v_cond, array['op', 'text']) or v_cond ->> 'op' is distinct from 'contains'
           or jsonb_typeof(v_cond -> 'text') <> 'string' or length(v_cond ->> 'text') > 200 then
          perform private.report_fail('A custom field filter is not one this field takes.');
        end if;
      when v_type in ('number', 'date') then
        if not private.report_keys_ok(v_cond, array['op', 'min', 'max']) or v_cond ->> 'op' is distinct from 'range'
           or not (v_cond ? 'min' and v_cond ? 'max') then
          perform private.report_fail('A custom field filter is not one this field takes.');
        end if;
        foreach v_bound in array array['min', 'max'] loop
          if jsonb_typeof(v_cond -> v_bound) = 'null' then
            continue;
          end if;
          if v_type = 'number' and (jsonb_typeof(v_cond -> v_bound) <> 'number'
                                    or abs((v_cond ->> v_bound)::numeric) > 1e15) then
            perform private.report_fail('A custom field filter is not one this field takes.');
          end if;
          if v_type = 'date' and (jsonb_typeof(v_cond -> v_bound) <> 'string'
                                  or not private.report_is_date(v_cond ->> v_bound)) then
            perform private.report_fail('A custom field filter is not one this field takes.');
          end if;
        end loop;
      when v_type = 'checkbox' then
        if not private.report_keys_ok(v_cond, array['op', 'value']) or v_cond ->> 'op' is distinct from 'is'
           or jsonb_typeof(v_cond -> 'value') <> 'boolean' then
          perform private.report_fail('A custom field filter is not one this field takes.');
        end if;
    end case;
  end loop;
end
$$;


-- -------------------------------------------------------------------------------------
-- A condition ("where") on one field, as SQL. The value is read from the definition at
-- run time; only the condition's position (an integer) enters the text.
-- -------------------------------------------------------------------------------------

create function private.report_condition(p_entity text, p_index integer, p_item jsonb)
returns text
language plpgsql stable
set search_path = ''
as $$
declare
  v_f private.report_field_def;
  v_op text;
  v_value jsonb;
  v_param text := format('($1 -> %L -> %s -> %L)', 'where', p_index, 'value');
  v_expr text;
  v_key text;
  v_list text;
  v_e jsonb;
  v_sym text;
begin
  if not private.report_keys_ok(p_item, array['field', 'op', 'value'])
     or coalesce(jsonb_typeof(p_item -> 'field'), '') <> 'string'
     or coalesce(jsonb_typeof(p_item -> 'op'), '') <> 'string' then
    perform private.report_fail('A condition needs a field and a comparison.');
  end if;
  v_f := private.report_field(p_entity, p_item ->> 'field');
  if v_f is null then
    perform private.report_fail('A condition names a field these records do not have.');
  end if;
  v_op := p_item ->> 'op';
  v_value := p_item -> 'value';

  if v_op in ('is_set', 'is_not_set') then
    if p_item ? 'value' or v_f.kind in ('count', 'boolean') then
      perform private.report_fail('That comparison does not take a value for this field.');
    end if;
    v_expr := case v_f.kind
      when 'multi' then format('exists (select 1 from (%s) e)', v_f.explode_sql)
      when 'option' then format('(%s) is not null', v_f.key_sql)
      when 'member' then format('(%s) is not null', v_f.key_sql)
      when 'text' then format('nullif(%s, %L) is not null', v_f.value_sql, '')
      else format('(%s) is not null', v_f.value_sql)
    end;
    return case when v_op = 'is_set' then v_expr else format('not (%s)', v_expr) end;
  end if;

  case v_f.kind
    when 'text' then
      if v_op not in ('contains', 'equals') or coalesce(jsonb_typeof(v_value), '') <> 'string'
         or length(v_value #>> '{}') not between 1 and 200 then
        perform private.report_fail('A text condition is "contains" or "equals" with some text.');
      end if;
      if v_op = 'contains' then
        return format('strpos(lower(coalesce(%s, %L)), lower(%s #>> %L)) > 0', v_f.value_sql, '', v_param, '{}');
      end if;
      return format('lower(%s) = lower(%s #>> %L)', v_f.value_sql, v_param, '{}');

    when 'number', 'count', 'date' then
      v_sym := case v_op when 'eq' then '=' when 'neq' then '<>' when 'gt' then '>' when 'gte' then '>='
                         when 'lt' then '<' when 'lte' then '<=' end;
      if v_sym is null then
        perform private.report_fail('Compare numbers and dates with equal, before, after or between.');
      end if;
      if v_f.kind = 'date' then
        if coalesce(jsonb_typeof(v_value), '') <> 'string' or not private.report_is_date(v_value #>> '{}') then
          perform private.report_fail('A date condition needs a calendar day.');
        end if;
        return format('(%s) %s (%s #>> %L)::date', v_f.value_sql, v_sym, v_param, '{}');
      end if;
      if coalesce(jsonb_typeof(v_value), '') <> 'number' or abs((v_value #>> '{}')::numeric) > 1e15 then
        perform private.report_fail('A number condition needs a number.');
      end if;
      v_expr := case when v_f.kind = 'count' then format('cardinality(%s)', v_f.value_sql) else v_f.value_sql end;
      return format('(%s) %s (%s #>> %L)::numeric', v_expr, v_sym, v_param, '{}');

    when 'boolean' then
      if v_op <> 'is' or coalesce(jsonb_typeof(v_value), '') <> 'boolean' then
        perform private.report_fail('A yes-or-no condition is "is" yes or no.');
      end if;
      return format('coalesce(%s, false) = (%s = %L::jsonb)', v_f.value_sql, v_param, 'true');

    when 'option', 'member', 'enum', 'multi' then
      if v_op not in ('in', 'not_in') or coalesce(jsonb_typeof(v_value), '') <> 'array'
         or jsonb_array_length(v_value) not between 1 and 100 then
        perform private.report_fail('Choose up to 100 values for this condition.');
      end if;
      for v_e in select e from jsonb_array_elements(v_value) e loop
        if jsonb_typeof(v_e) <> 'string'
           or (v_f.choices is not null and not ((v_e #>> '{}') = any (v_f.choices)))
           or (v_f.choices is null and not private.report_is_guid(v_e #>> '{}')) then
          perform private.report_fail('A condition names a value this field does not have.');
        end if;
      end loop;
      v_list := format('array(select jsonb_array_elements_text(%s))', v_param);
      if v_f.kind = 'multi' then
        v_expr := format('exists (select 1 from (%s) e where e.k = any (%s))', v_f.explode_sql, v_list);
        return case when v_op = 'in' then v_expr else format('not %s', v_expr) end;
      end if;
      v_key := case when v_f.kind = 'enum' then v_f.value_sql else v_f.key_sql end;
      if v_op = 'in' then
        return format('(%s) = any (%s)', v_key, v_list);
      end if;
      return format('((%s) is null or not ((%s) = any (%s)))', v_key, v_key, v_list);
  end case;
  perform private.report_fail('A condition names a field these records do not have.');
  return null;
end
$$;


-- -------------------------------------------------------------------------------------
-- 3. Validate and compile. Returns {"sql": <statement>, "columns": [...]}. The statement
-- takes the parameters described above the catalog plus $1 (the definition) and $6 (the
-- ids of the rows the filters chose), and returns {"rows": [...], "total": n}.
-- -------------------------------------------------------------------------------------

create function private.report_compile(p_def jsonb)
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  c_entities constant text[] := array['initiatives', 'communications', 'tasks', 'members', 'committees',
                                      'departments'];
  c_has_ref constant text[] := array['initiatives', 'communications', 'tasks', 'departments'];
  v_entity text;
  v_mode text;
  v_limit integer := 100;
  v_item jsonb;
  v_f private.report_field_def;
  v_field text;
  v_i integer;
  v_n integer;
  v_base text[] := array['r.id as _id'];
  v_where text[] := array['r.id = any ($6)'];
  v_join text := '';
  v_outputs text[] := '{}';
  v_sort_of text[] := '{}';
  v_columns jsonb := '[]';
  v_vals text[] := '{}';
  v_keys text[] := '{}';
  v_cells text[] := '{}';
  v_group_cols text[] := '{}';
  v_tiebreak text[] := '{}';
  v_aggs text[] := '{}';
  v_order text[] := '{}';
  v_explodes integer := 0;
  v_bucket text;
  v_fn text;
  v_dir text;
  v_pos integer;
  v_measures integer := 0;
  v_groups integer := 0;
  v_value text;
  v_sql text;
begin
  -- Shape --------------------------------------------------------------------------------
  if p_def is null or jsonb_typeof(p_def) <> 'object' then
    perform private.report_fail('A report is a set of choices, not text.');
  end if;
  if length(p_def::text) > 20000 then
    perform private.report_fail('This report has too many choices.');
  end if;
  if not private.report_keys_ok(p_def, array['version', 'entity', 'mode', 'columns', 'groupBy', 'measures',
                                               'where', 'filters', 'custom', 'sort', 'limit', 'display']) then
    perform private.report_fail('The report has a setting reports do not take.');
  end if;
  if p_def -> 'version' is distinct from '1'::jsonb then
    perform private.report_fail('This report was made by a version of the builder that no longer exists.');
  end if;
  v_entity := case when jsonb_typeof(p_def -> 'entity') = 'string' then p_def ->> 'entity' end;
  if v_entity is null or not (v_entity = any (c_entities)) then
    perform private.report_fail('Choose initiatives, communications, tasks, members, committees or departments.');
  end if;
  v_mode := case when jsonb_typeof(p_def -> 'mode') = 'string' then p_def ->> 'mode' end;
  if v_mode is null or v_mode not in ('list', 'summary') then
    perform private.report_fail('Choose rows or totals.');
  end if;
  if p_def ? 'limit' then
    if not private.report_is_int(p_def -> 'limit', 1, 500) then
      perform private.report_fail('Show between 1 and 500 rows.');
    end if;
    v_limit := (p_def ->> 'limit')::integer;
  end if;
  perform private.report_check_filters(p_def -> 'filters');
  perform private.report_check_custom(v_entity, p_def -> 'custom');
  foreach v_field in array array['columns', 'groupBy', 'measures', 'where', 'sort'] loop
    if p_def ? v_field and jsonb_typeof(p_def -> v_field) <> 'array' then
      perform private.report_fail('The report''s lists are not lists.');
    end if;
  end loop;

  -- Conditions ---------------------------------------------------------------------------
  v_n := coalesce(jsonb_array_length(p_def -> 'where'), 0);
  if v_n > 10 then
    perform private.report_fail('Use at most 10 conditions.');
  end if;
  for v_i in 0 .. v_n - 1 loop
    v_where := v_where || private.report_condition(v_entity, v_i, p_def -> 'where' -> v_i);
  end loop;

  if v_mode = 'list' then
    -- Rows: one per record, the chosen columns -------------------------------------------
    if coalesce(jsonb_array_length(p_def -> 'groupBy'), 0) > 0
       or coalesce(jsonb_array_length(p_def -> 'measures'), 0) > 0 then
      perform private.report_fail('Rows have columns; totals have groupings and measures.');
    end if;
    v_n := coalesce(jsonb_array_length(p_def -> 'columns'), 0);
    if v_n not between 1 and 20 then
      perform private.report_fail('Choose between 1 and 20 columns.');
    end if;
    for v_i in 0 .. v_n - 1 loop
      v_item := p_def -> 'columns' -> v_i;
      v_field := case when jsonb_typeof(v_item) = 'string' then v_item #>> '{}' end;
      v_f := private.report_field(v_entity, v_field);
      if v_f is null then
        perform private.report_fail('A column names a field these records do not have.');
      end if;
      if v_field = any (v_outputs) then
        perform private.report_fail('Each column appears once.');
      end if;
      v_outputs := v_outputs || v_field;
      v_base := v_base || format('%s as c%s', v_f.value_sql, v_i);
      if v_f.kind in ('option', 'member') then
        v_base := v_base || format('%s as k%s', v_f.key_sql, v_i);
        v_keys := v_keys || format('q.k%s', v_i);
      else
        v_keys := v_keys || 'null'::text;
      end if;
      if v_f.kind = 'count' then
        v_vals := v_vals || format('cardinality(q.c%s)', v_i);
        v_cells := v_cells || format('%L, q.c%s', v_i::text, v_i);
        v_sort_of := v_sort_of || format('cardinality(b.c%s)', v_i);
      else
        v_vals := v_vals || format('q.c%s', v_i);
        v_sort_of := v_sort_of || format('b.c%s', v_i);
      end if;
      v_columns := v_columns || jsonb_build_object('key', v_field, 'kind', v_f.kind, 'ids', v_f.ids_table);
    end loop;
    v_tiebreak := array['b._id'];
    if v_entity = any (c_has_ref) then
      v_base := v_base || 'r.ref as _ref'::text;
    end if;
  else
    -- Totals: groups and measures -------------------------------------------------------
    if coalesce(jsonb_array_length(p_def -> 'columns'), 0) > 0 then
      perform private.report_fail('Rows have columns; totals have groupings and measures.');
    end if;
    v_n := coalesce(jsonb_array_length(p_def -> 'groupBy'), 0);
    if v_n > 2 then
      perform private.report_fail('Group by at most two fields.');
    end if;
    v_groups := v_n;
    for v_i in 0 .. v_n - 1 loop
      v_item := p_def -> 'groupBy' -> v_i;
      if not private.report_keys_ok(v_item, array['field', 'bucket'])
         or coalesce(jsonb_typeof(v_item -> 'field'), '') <> 'string' then
        perform private.report_fail('A grouping needs a field.');
      end if;
      v_field := v_item ->> 'field';
      v_f := private.report_field(v_entity, v_field);
      if v_f is null or v_f.kind not in ('text', 'option', 'member', 'enum', 'boolean', 'date', 'multi') then
        perform private.report_fail('A grouping names a field these records cannot be grouped by.');
      end if;
      if v_field = any (v_outputs) then
        perform private.report_fail('Group by each field once.');
      end if;
      v_bucket := null;
      if v_item ? 'bucket' then
        v_bucket := case when jsonb_typeof(v_item -> 'bucket') = 'string' then v_item ->> 'bucket' end;
        if v_f.kind <> 'date' or v_bucket is null or v_bucket not in ('day', 'month', 'year') then
          perform private.report_fail('Dates group by day, month or year.');
        end if;
      end if;
      v_outputs := v_outputs || v_field;
      case v_f.kind
        when 'multi' then
          v_explodes := v_explodes + 1;
          if v_explodes > 1 then
            perform private.report_fail('Only one grouping can list several values per record.');
          end if;
          v_join := format(' left join lateral (%s) x on true', v_f.explode_sql);
          v_base := v_base || format('x.k as k%s', v_i) || format('x.v as g%s', v_i);
        when 'option', 'member' then
          v_base := v_base || format('%s as k%s', v_f.key_sql, v_i) || format('%s as g%s', v_f.value_sql, v_i);
        when 'date' then
          v_value := case coalesce(v_bucket, 'day')
            when 'day' then format('(%s)', v_f.value_sql)
            else format('(date_trunc(%L, %s)::date)', v_bucket, v_f.value_sql) end;
          v_base := v_base || format('%s::text as k%s', v_value, v_i) || format('%s as g%s', v_value, v_i);
        else
          v_base := v_base || format('(%s)::text as k%s', v_f.value_sql, v_i)
                           || format('%s as g%s', v_f.value_sql, v_i);
      end case;
      v_group_cols := v_group_cols || format('b.k%s', v_i) || format('b.g%s', v_i);
      v_vals := v_vals || format('q.g%s', v_i);
      v_keys := v_keys || format('q.k%s', v_i);
      v_sort_of := v_sort_of || format('g.g%s', v_i);
      v_tiebreak := v_tiebreak || format('g.k%s', v_i);
      v_columns := v_columns || jsonb_build_object('key', v_field, 'kind', v_f.kind, 'bucket', v_bucket);
    end loop;

    v_n := coalesce(jsonb_array_length(p_def -> 'measures'), 0);
    if v_n not between 1 and 6 then
      perform private.report_fail('Choose between 1 and 6 measures.');
    end if;
    v_measures := v_n;
    for v_i in 0 .. v_n - 1 loop
      v_item := p_def -> 'measures' -> v_i;
      if not private.report_keys_ok(v_item, array['fn', 'field'])
         or coalesce(jsonb_typeof(v_item -> 'fn'), '') <> 'string' then
        perform private.report_fail('A measure needs a calculation.');
      end if;
      v_fn := v_item ->> 'fn';
      if v_fn = 'count' then
        if v_item ? 'field' then
          perform private.report_fail('A count counts records; it does not take a field.');
        end if;
        v_aggs := v_aggs || format('count(distinct b._id) as m%s', v_i);
        v_columns := v_columns || jsonb_build_object('key', 'm' || v_i, 'kind', 'measure', 'fn', 'count');
      elsif v_fn in ('sum', 'avg', 'min', 'max') then
        v_field := case when jsonb_typeof(v_item -> 'field') = 'string' then v_item ->> 'field' end;
        v_f := private.report_field(v_entity, v_field);
        if v_f is null or not (v_f.kind in ('number', 'count') or (v_f.kind = 'date' and v_fn in ('min', 'max'))) then
          perform private.report_fail('Sums and averages take a number; earliest and latest take a number or date.');
        end if;
        v_value := case when v_f.kind = 'count' then format('cardinality(%s)', v_f.value_sql) else v_f.value_sql end;
        v_base := v_base || format('%s as x%s', v_value, v_i);
        v_aggs := v_aggs || case v_fn
          when 'sum' then format('coalesce(sum(b.x%1$s), 0) as m%1$s', v_i)
          when 'avg' then format('round(avg(b.x%1$s), 1) as m%1$s', v_i)
          when 'min' then format('min(b.x%1$s) as m%1$s', v_i)
          else format('max(b.x%1$s) as m%1$s', v_i) end;
        v_columns := v_columns || jsonb_build_object('key', 'm' || v_i, 'kind', 'measure', 'fn', v_fn,
                                                     'field', v_field, 'fieldKind', v_f.kind);
      else
        perform private.report_fail('A measure is a count, sum, average, earliest or latest.');
      end if;
      v_outputs := v_outputs || ('m' || v_i);
      v_vals := v_vals || format('q.m%s', v_i);
      v_sort_of := v_sort_of || format('g.m%s', v_i);
    end loop;
  end if;

  -- Sort -----------------------------------------------------------------------------------
  v_n := coalesce(jsonb_array_length(p_def -> 'sort'), 0);
  if v_n > 3 then
    perform private.report_fail('Sort by at most three things.');
  end if;
  for v_i in 0 .. v_n - 1 loop
    v_item := p_def -> 'sort' -> v_i;
    if not private.report_keys_ok(v_item, array['by', 'dir'])
       or coalesce(jsonb_typeof(v_item -> 'by'), '') <> 'string' then
      perform private.report_fail('A sort needs something to sort by.');
    end if;
    v_pos := array_position(v_outputs, v_item ->> 'by');
    if v_pos is null then
      perform private.report_fail('Sort by a column, grouping or measure the report shows.');
    end if;
    v_dir := coalesce(v_item ->> 'dir', 'asc');
    if v_dir not in ('asc', 'desc') or (v_item ? 'dir' and jsonb_typeof(v_item -> 'dir') <> 'string') then
      perform private.report_fail('Sort up or down.');
    end if;
    v_order := v_order || format('%s %s nulls last', v_sort_of[v_pos], v_dir);
  end loop;
  if cardinality(v_order) = 0 and cardinality(v_sort_of) > 0 and (v_mode = 'list' or v_groups > 0) then
    v_order := array[format('%s asc nulls last', v_sort_of[1])];
  end if;
  v_order := v_order || array(select t || ' asc nulls last' from unnest(v_tiebreak) t);

  -- Display: presentation only, but still a closed set ------------------------------------
  if p_def ? 'display' then
    if not private.report_keys_ok(p_def -> 'display', array['kind', 'measure'])
       or coalesce(p_def -> 'display' ->> 'kind', '') not in ('table', 'bar')
       or jsonb_typeof(p_def -> 'display' -> 'kind') <> 'string' then
      perform private.report_fail('Show the report as a table or a bar chart.');
    end if;
    if p_def -> 'display' ->> 'kind' = 'bar' and (v_mode <> 'summary' or v_groups = 0) then
      perform private.report_fail('A bar chart needs totals grouped by a field.');
    end if;
    if p_def -> 'display' ? 'measure'
       and (v_mode <> 'summary' or not private.report_is_int(p_def -> 'display' -> 'measure', 0, v_measures - 1)) then
      perform private.report_fail('The chart shows one of the report''s measures.');
    end if;
  end if;

  -- The statement --------------------------------------------------------------------------
  if v_mode = 'list' then
    v_sql := format(
      'with b as (select %s from public.%I r where %s) '
      'select jsonb_build_object(%L, coalesce(jsonb_agg(jsonb_build_object(%L, q._id, %L, %s, %L, jsonb_build_array(%s), '
      '%L, jsonb_build_array(%s), %L, %s) order by q._ord), %L::jsonb), %L, coalesce(max(q._total), 0)) '
      'from (select b.*, count(*) over () as _total, row_number() over (order by %s) as _ord '
      'from b order by %s limit %s) q',
      array_to_string(v_base, ', '), v_entity, array_to_string(v_where, ' and '),
      'rows', 'id', 'ref', case when v_entity = any (c_has_ref) then 'q._ref' else 'null::text' end,
      'v', array_to_string(v_vals, ', '),
      'k', array_to_string(v_keys, ', '),
      'cells', case when cardinality(v_cells) > 0
                 then format('jsonb_build_object(%s)', array_to_string(v_cells, ', ')) else 'null::jsonb' end,
      '[]', 'total',
      array_to_string(v_order, ', '), array_to_string(v_order, ', '), v_limit);
  else
    v_sql := format(
      'with b as (select %s from public.%I r%s where %s), '
      'g as (select %s array_agg(distinct b._id) filter (where b._id is not null) as _ids from b%s) '
      'select jsonb_build_object(%L, coalesce(jsonb_agg(jsonb_build_object(%L, jsonb_build_array(%s), %L, jsonb_build_array(%s), '
      '%L, to_jsonb(coalesce(q._ids, %L::uuid[]))) order by q._ord), %L::jsonb), %L, coalesce(max(q._total), 0)) '
      'from (select g.*, count(*) over () as _total, row_number() over (order by %s) as _ord '
      'from g order by %s limit %s) q',
      array_to_string(v_base, ', '), v_entity, v_join, array_to_string(v_where, ' and '),
      case when cardinality(v_group_cols) > 0 then array_to_string(v_group_cols, ', ') || ', ' else '' end
        || array_to_string(v_aggs, ', ') || ',',
      case when cardinality(v_group_cols) > 0 then ' group by ' || array_to_string(v_group_cols, ', ') else '' end,
      'rows', 'k', array_to_string(v_keys, ', '), 'v', array_to_string(v_vals, ', '),
      'ids', '{}', '[]', 'total',
      coalesce(nullif(array_to_string(v_order, ', '), ''), '1'),
      coalesce(nullif(array_to_string(v_order, ', '), ''), '1'), v_limit);
  end if;

  return jsonb_build_object('sql', v_sql, 'columns', v_columns, 'limit', v_limit);
end
$$;


-- -------------------------------------------------------------------------------------
-- 4. Run a definition: the rows the filters choose, then the compiled statement.
-- -------------------------------------------------------------------------------------

create function private.report_execute(p_def jsonb, p_now timestamptz default now())
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  v_compiled jsonb;
  v_entity text;
  f private.filters;
  v_filters jsonb;
  v_custom jsonb;
  v_today date := private.app_today(p_now);
  v_overdue integer;
  v_rows uuid[];
  v_others jsonb;
  v_ini_p uuid[] := '{}';
  v_ini_any uuid[] := '{}';
  v_com_p uuid[] := '{}';
  v_tasks_open uuid[] := '{}';
  v_tasks_done uuid[] := '{}';
  v_result jsonb;
begin
  -- Everything is checked before anything is read.
  v_compiled := private.report_compile(p_def);
  v_entity := p_def ->> 'entity';
  f := private.parse_filters(coalesce(p_def -> 'filters', '{}'::jsonb));
  v_filters := private.metric_filters(coalesce(p_def -> 'filters', '{}'::jsonb), f.period_from, f.period_to);
  v_custom := coalesce(p_def -> 'custom', '{}'::jsonb);
  select s.overdue_update_days into v_overdue from public.settings s where s.id;
  v_overdue := coalesce(v_overdue, 14);

  case v_entity
    when 'initiatives' then
      v_rows := array(select i.id from public.filter_initiatives(v_filters, 'all', v_custom) i);
    when 'communications' then
      v_rows := array(select c.id from public.filter_communications(v_filters, '{}'::jsonb, v_custom) c);
    when 'tasks' then
      v_rows := array(select t.id from public.filter_tasks(v_filters, '{}'::jsonb) t);
    when 'members' then
      -- The member filter chooses the rows; the other filters shape the counts, as in the
      -- Senator report (a committee filter counts that committee's initiatives; the
      -- "committees" field, as a condition, chooses a committee's members).
      v_rows := array(select m.id from public.members m
                      where cardinality(f.member) = 0 or m.id = any (f.member));
      v_others := v_filters - 'member';
    when 'committees' then
      v_rows := array(select c.id from public.committees c
                      where cardinality(f.committee) = 0 or c.id = any (f.committee));
      v_others := v_filters - 'committee';
    when 'departments' then
      v_rows := array(select d.id from public.departments d
                      where (cardinality(f.department) = 0 or d.id = any (f.department))
                        and public.custom_fields_match(d.custom_fields, v_custom));
      v_others := v_filters - 'department';
  end case;

  if v_others is not null then
    v_ini_p := array(select i.id from public.filter_initiatives(v_others) i);
    v_ini_any := array(select i.id from public.filter_initiatives(private.metric_any_date(v_others)) i);
    v_com_p := array(select c.id from public.filter_communications(v_others) c);
    v_tasks_open := array(select t.id from public.filter_tasks(private.metric_any_date(v_others),
                                                                 '{"status": ["open"]}'::jsonb) t);
    v_tasks_done := array(select t.id from public.filter_tasks(v_others, '{"status": ["done"]}'::jsonb) t);
  end if;

  execute v_compiled ->> 'sql' into v_result
    using p_def, f.period_from, f.period_to, v_today, v_overdue, v_rows, v_ini_p, v_ini_any, v_com_p,
          v_tasks_open, v_tasks_done, coalesce(v_others, v_filters), p_now;

  return v_result || jsonb_build_object(
    'entity', v_entity,
    'mode', p_def ->> 'mode',
    'columns', v_compiled -> 'columns',
    'limit', v_compiled -> 'limit',
    'period', jsonb_build_object('from', f.period_from, 'to', f.period_to));
end
$$;


-- -------------------------------------------------------------------------------------
-- 5. The entry point: the Reports and Analytics tab is Leadership's (D4).
-- -------------------------------------------------------------------------------------

create function public.run_report(p_definition jsonb, p_now timestamptz default now())
returns jsonb
language plpgsql stable
set search_path = ''
as $$
begin
  if not private.has_capability('reports_tab') then
    raise exception 'Custom reports are part of Reports and Analytics, which is for Leadership.'
      using errcode = '42501';
  end if;
  return private.report_execute(p_definition, p_now);
end
$$;

revoke execute on function public.run_report(jsonb, timestamptz) from public, anon;
grant execute on function public.run_report(jsonb, timestamptz) to authenticated;

-- The helpers run inside the invoker function above, so members need them; anon does not.
revoke execute on function private.report_catalog(), private.report_field(text, text),
  private.report_fail(text), private.report_keys_ok(jsonb, text[]), private.report_is_guid(text),
  private.report_is_date(text), private.report_is_int(jsonb, integer, integer),
  private.report_check_filters(jsonb), private.report_check_custom(text, jsonb),
  private.report_condition(text, integer, jsonb), private.report_compile(jsonb),
  private.report_execute(jsonb, timestamptz) from public, anon;
grant execute on function private.report_catalog(), private.report_field(text, text),
  private.report_fail(text), private.report_keys_ok(jsonb, text[]), private.report_is_guid(text),
  private.report_is_date(text), private.report_is_int(jsonb, integer, integer),
  private.report_check_filters(jsonb), private.report_check_custom(text, jsonb),
  private.report_condition(text, integer, jsonb), private.report_compile(jsonb),
  private.report_execute(jsonb, timestamptz) to authenticated, service_role;
