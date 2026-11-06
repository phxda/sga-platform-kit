-- =====================================================================================
-- Task 11.4: finance requests in the rest of the platform.
--
--   * settings.finance_stall_days: how long an open request may sit in one status before
--     its SGA contact is reminded (Settings > Finance).
--   * finance statuses join the Settings lists helpers (usage, reassign, reorder, default),
--     so a status in use shows its count, can be moved, and is never deleted from under a
--     request.
--   * run_reminders also reminds about overdue and stalled finance requests. Reminders and
--     escalations go only to members who hold finance access.
--   * public.search_finance: global search for finance requests, returning nothing to a caller
--     without finance_access. (public.search itself is unchanged.)
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- 1. Setting
-- -------------------------------------------------------------------------------------

alter table public.settings
  add column finance_stall_days integer not null default 14 check (finance_stall_days between 1 and 365);
grant update (finance_stall_days) on public.settings to authenticated;


-- -------------------------------------------------------------------------------------
-- 2. Does this member hold finance access? (the job's check for other people)
-- -------------------------------------------------------------------------------------

-- Same rule as private.current_capabilities() for finance_access, for a named member: active,
-- with a current Leadership-tier position or a current position in the Finance committee.
create function private.member_has_finance_access(p_member uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.members m where m.id = p_member and m.status = 'active')
     and exists (
       select 1
       from public.member_positions mp
       join public.positions p on p.id = mp.position_id
       where mp.member_id = p_member
         and private.position_is_current(mp.assigned_at, mp.ended_at)
         and (p.tier = 'leadership'
              or coalesce(mp.committee_id, p.committee_id) = private.finance_committee_id())
     )
$$;
revoke execute on function private.member_has_finance_access(uuid) from public, anon, authenticated;


-- -------------------------------------------------------------------------------------
-- 3. Settings lists: finance statuses
-- -------------------------------------------------------------------------------------

create or replace function private.config_list_table(p_list text)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select case
    when p_list in ('initiative_statuses', 'outcomes', 'categories', 'communication_channels',
                    'communication_statuses', 'finance_statuses', 'custom_field_defs') then p_list
  end
$$;

create or replace function public.set_config_list_default(p_list text, p_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_table text := private.config_list_table(p_list);
  v_count integer;
begin
  if v_table is null or p_list not in ('initiative_statuses', 'communication_channels',
                                       'communication_statuses', 'finance_statuses') then
    raise exception 'The list "%" has no default', p_list using errcode = '22023';
  end if;
  execute format('update public.%I set is_default = false where is_default and id <> $1', v_table) using p_id;
  execute format('update public.%I set is_default = true where id = $1 and not is_archived', v_table) using p_id;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'That entry wasn''t found, is archived, or you can''t change it.'
      using errcode = 'P0002', hint = 'show';
  end if;
end
$$;

create or replace function public.config_list_usage(p_list text)
returns table (id uuid, uses bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.require_administer();
  if p_list not in ('initiative_statuses', 'outcomes', 'categories', 'communication_channels',
                    'communication_statuses', 'finance_statuses') then
    raise exception 'Unknown list "%"', p_list using errcode = '22023';
  end if;
  return query execute case p_list
    when 'initiative_statuses' then
      'select s, sum(n)::bigint from (
         select status_id s, count(*) n from public.initiatives group by 1
         union all select status_id, count(*) from public.progress_updates where status_id is not null group by 1
       ) u group by s'
    when 'outcomes' then
      'select outcome_id, count(*)::bigint from public.initiatives where outcome_id is not null group by 1'
    when 'categories' then
      'select category_id, count(*)::bigint from public.initiatives group by 1'
    when 'communication_channels' then
      'select channel_id, count(*)::bigint from public.communications group by 1'
    when 'communication_statuses' then
      'select status_id, count(*)::bigint from public.communications group by 1'
    when 'finance_statuses' then
      'select s, sum(n)::bigint from (
         select status_id s, count(*) n from public.finance_requests group by 1
         union all select status_id, count(*) from public.finance_actions where status_id is not null group by 1
       ) u group by s'
    else null end;
end
$$;

create or replace function public.reassign_config_entry(p_list text, p_from uuid, p_to uuid)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_n integer;
  v_target_ok boolean;
begin
  perform private.require_administer();
  if p_from = p_to then
    raise exception 'Choose a different entry to move the records to.' using errcode = '22023', hint = 'show';
  end if;
  if p_list not in ('initiative_statuses', 'outcomes', 'categories', 'communication_channels',
                    'communication_statuses', 'finance_statuses') then
    raise exception 'Unknown list "%"', p_list using errcode = '22023';
  end if;
  execute format('select exists (select 1 from public.%I where id = $1 and not is_archived)', p_list)
    into v_target_ok using p_to;
  if not v_target_ok then
    raise exception 'Choose an entry that is not archived.' using errcode = '22023', hint = 'show';
  end if;

  if p_list = 'initiative_statuses' then
    update public.initiatives set status_id = p_to where status_id = p_from;
    get diagnostics v_n = row_count; v_count := v_count + v_n;
    update public.progress_updates set status_id = p_to where status_id = p_from;
    get diagnostics v_n = row_count; v_count := v_count + v_n;
  elsif p_list = 'outcomes' then
    update public.initiatives set outcome_id = p_to where outcome_id = p_from;
    get diagnostics v_n = row_count; v_count := v_count + v_n;
  elsif p_list = 'categories' then
    update public.initiatives set category_id = p_to where category_id = p_from;
    get diagnostics v_n = row_count; v_count := v_count + v_n;
  elsif p_list = 'communication_channels' then
    update public.communications set channel_id = p_to where channel_id = p_from;
    get diagnostics v_n = row_count; v_count := v_count + v_n;
  elsif p_list = 'finance_statuses' then
    -- The request rules still apply: moving into a closed kind needs the request's outcome note.
    update public.finance_requests set status_id = p_to where status_id = p_from;
    get diagnostics v_n = row_count; v_count := v_count + v_n;
    update public.finance_actions set status_id = p_to where status_id = p_from;
    get diagnostics v_n = row_count; v_count := v_count + v_n;
  else
    update public.communications set status_id = p_to where status_id = p_from;
    get diagnostics v_n = row_count; v_count := v_count + v_n;
  end if;
  return v_count;
end
$$;


-- -------------------------------------------------------------------------------------
-- 4. Global search for finance requests
-- -------------------------------------------------------------------------------------

do $$ begin perform extensions.similarity('a', 'a'); end $$;

-- Same row shape as public.search, so the app merges the two. Empty unless the caller holds
-- finance_access (row security would hide the rows anyway; this makes the refusal explicit).
create function public.search_finance(p_query text, p_limit int default 8)
returns table (
  record_type text,
  id uuid,
  ref text,
  title text,
  subtitle text,
  url text,
  rank real,
  status_kind public.status_kind,
  status_label text,
  is_exact boolean
)
language plpgsql stable
set search_path = ''
set pg_trgm.word_similarity_threshold = '0.5'
set plan_cache_mode = 'force_custom_plan'
as $$
declare
  v_q text := left(btrim(coalesce(p_query, '')), 120);
  v_esc text;
  v_limit int := least(greatest(coalesce(p_limit, 8), 1), 25);
  v_ref text;
  v_m text[];
  v_n text;
  v_tsq tsquery;
begin
  if length(v_q) < 2 or not private.has_capability('finance_access') then
    return;
  end if;
  v_esc := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  v_tsq := websearch_to_tsquery('english'::regconfig, v_q);
  v_m := regexp_match(v_q, '^\s*([Ff][Ii][Nn])\s*-?\s*(\d{1,9})\s*$');
  if v_m is not null then
    v_n := regexp_replace(v_m[2], '^0+(?=\d)', '');
    v_ref := 'FIN-' || repeat('0', greatest(4 - length(v_n), 0)) || v_n;
  end if;

  return query
  select 'finance_request'::text, f.id, f.ref, f.title,
         concat_ws(' · ', f.rso_name, '$' || to_char(f.requested_amount_cents / 100.0, 'FM999,999,990.00')),
         '/finance/' || f.ref, 10::real,
         case st.kind when 'requested' then 'proposed' when 'in_review' then 'active'
           when 'approved' then 'planned' when 'paid' then 'done' when 'denied' then 'discontinued'
           else 'paused' end::public.status_kind,
         st.label, true
  from public.finance_requests f
  join public.finance_statuses st on st.id = f.status_id
  where v_ref is not null and f.ref = v_ref

  union all
  select 'finance_request'::text, x.id, x.ref, x.title,
         concat_ws(' · ', x.rso_name, '$' || to_char(x.requested_amount_cents / 100.0, 'FM999,999,990.00')),
         '/finance/' || x.ref, x.score,
         case st.kind when 'requested' then 'proposed' when 'in_review' then 'active'
           when 'approved' then 'planned' when 'paid' then 'done' when 'denied' then 'discontinued'
           else 'paused' end::public.status_kind,
         st.label, false
  from (
    select f.id, f.ref, f.title, f.rso_name, f.requested_amount_cents, f.status_id,
           greatest(private.name_rank(v_q, v_esc, f.title),
                    private.name_rank(v_q, v_esc, coalesce(f.rso_name, '')) * 0.9,
                    0.6 * ts_rank_cd(f.search_vector, v_tsq, 32))::real as score
    from public.finance_requests f
    where not f.is_archived
      and f.ref is distinct from v_ref
      and (f.title ilike '%' || v_esc || '%' escape '\'
        or f.rso_name ilike '%' || v_esc || '%' escape '\'
        or f.po_invoice_number ilike '%' || v_esc || '%' escape '\'
        or (v_q operator(extensions.<%) f.title and extensions.word_similarity(v_q, f.title) >= 0.6)
        or f.search_vector @@ v_tsq)
    order by score desc, f.created_at desc
    limit v_limit
  ) x
  join public.finance_statuses st on st.id = x.status_id

  order by 7 desc, 4;
end
$$;

revoke execute on function public.search_finance(text, int) from public, anon;
grant execute on function public.search_finance(text, int) to authenticated;


-- -------------------------------------------------------------------------------------
-- 5. Reminders: overdue and stalled finance requests
-- -------------------------------------------------------------------------------------
-- (public.run_reminders below is the task 5.2 function plus the finance section at its end;
-- its grants are unchanged.)


create or replace function public.run_reminders(p_now timestamptz default now())
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_today date := private.app_today(p_now);
  v_overdue_days integer;
  v_delay integer;
  v_soon_days integer;
  v_reminders integer := 0;
  v_escalations integer := 0;
  v_due_soon integer := 0;
  v_stall_days integer;
  v_fin_overdue integer := 0;
  v_fin_stalled integer := 0;
  v_fin_escalations integer := 0;
  v_holders uuid[];
  r record;
  v_who uuid;
  v_period text;
  v_url text;
  v_since text;
begin
  select s.overdue_update_days, s.escalation_delay_days, s.due_soon_days
    into v_overdue_days, v_delay, v_soon_days
  from public.settings s where s.id;
  v_overdue_days := coalesce(v_overdue_days, 14);
  v_delay := coalesce(v_delay, 3);
  v_soon_days := coalesce(v_soon_days, 1);
  select s.finance_stall_days into v_stall_days from public.settings s where s.id;
  v_stall_days := coalesce(v_stall_days, 14);

  -- Active holders of the configured escalation positions (D6).
  select coalesce(array_agg(distinct mp.member_id), '{}') into v_holders
  from public.member_positions mp
  join public.escalation_recipient_positions e on e.position_id = mp.position_id
  join public.members m on m.id = mp.member_id
  where private.position_is_current(mp.assigned_at, mp.ended_at, p_now) and m.status = 'active';

  -- Initiatives whose update is overdue -------------------------------------------------
  for r in
    select i.id, i.ref, i.title, i.last_update_at,
           private.local_date(i.last_update_at) + v_overdue_days as overdue_since
    from public.initiatives i
    join public.initiative_statuses st on st.id = i.status_id
    where st.kind not in ('done', 'discontinued')
      and private.local_date(i.last_update_at) + v_overdue_days <= v_today
  loop
    v_period := to_char(r.last_update_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
    v_url := '/initiatives/' || r.ref;
    v_since := to_char(private.local_date(r.last_update_at), 'FMMon FMDD, YYYY');

    for v_who in
      select l.id from (select private.initiative_leads(r.id) as id) l
      join public.members m on m.id = l.id and m.status = 'active'
    loop
      if private.send_reminder('reminder', 'initiative_update_overdue', 'initiative', r.id, v_period,
           r.overdue_since, v_who,
           r.ref || ' needs a progress update',
           r.title || '. No update since ' || v_since || ' (' || (v_today - private.local_date(r.last_update_at))
             || ' days).',
           v_url) then
        v_reminders := v_reminders + 1;
      end if;
    end loop;

    if v_today >= r.overdue_since + v_delay then
      foreach v_who in array v_holders loop
        if private.send_reminder('escalation', 'escalated', 'initiative', r.id, v_period,
             r.overdue_since, v_who,
             'Escalated: ' || r.ref || ' is overdue for an update',
             r.title || '. No update since ' || v_since || '. Lead: '
               || coalesce((select string_agg(coalesce(m.display_name, 'unknown'), ', ')
                            from public.initiative_owners o join public.members m on m.id = o.member_id
                            where o.initiative_id = r.id and o.role = 'lead'), 'none')
               || '.',
             v_url) then
          v_escalations := v_escalations + 1;
        end if;
      end loop;
    end if;
  end loop;

  -- Overdue tasks and follow-ups --------------------------------------------------------
  for r in
    select t.id, t.ref, t.title, t.due_date, t.owner_id, t.due_date + 1 as overdue_since,
           coalesce(private.initiative_url(t.initiative_id),
                    (select '/communications/' || c.ref from public.communications c
                      where c.id = t.communication_id),
                    '/my-work') as url,
           (select m.display_name from public.members m where m.id = t.owner_id) as owner_name
    from public.tasks t
    where t.status = 'open' and t.due_date < v_today
  loop
    v_period := r.due_date::text;
    v_since := to_char(r.due_date, 'FMMon FMDD, YYYY');

    if exists (select 1 from public.members m where m.id = r.owner_id and m.status = 'active') then
      if private.send_reminder('reminder', 'task_overdue', 'task', r.id, v_period, r.overdue_since,
           r.owner_id, r.ref || ' is overdue', r.title || '. Was due ' || v_since || '.', r.url) then
        v_reminders := v_reminders + 1;
      end if;
    end if;

    if v_today >= r.overdue_since + v_delay then
      foreach v_who in array v_holders loop
        if private.send_reminder('escalation', 'escalated', 'task', r.id, v_period, r.overdue_since,
             v_who, 'Escalated: ' || r.ref || ' is overdue',
             r.title || '. Was due ' || v_since || '. Owner: ' || coalesce(r.owner_name, 'unknown') || '.',
             r.url) then
          v_escalations := v_escalations + 1;
        end if;
      end loop;
    end if;
  end loop;

  -- Tasks due soon (preference-controlled email; overdue_since is the day it would turn overdue)
  for r in
    select t.id, t.ref, t.title, t.due_date, t.owner_id,
           coalesce(private.initiative_url(t.initiative_id),
                    (select '/communications/' || c.ref from public.communications c
                      where c.id = t.communication_id),
                    '/my-work') as url
    from public.tasks t
    join public.members m on m.id = t.owner_id and m.status = 'active'
    where t.status = 'open' and t.due_date between v_today and v_today + v_soon_days
  loop
    if private.send_reminder('due_soon', 'task_due_soon', 'task', r.id, r.due_date::text, r.due_date + 1,
         r.owner_id,
         r.ref || case when r.due_date = v_today then ' is due today' else ' is due soon' end,
         r.title || '. Due ' || to_char(r.due_date, 'FMMon FMDD, YYYY') || '.', r.url) then
      v_due_soon := v_due_soon + 1;
    end if;
  end loop;

  -- Finance requests (task 11.4) -----------------------------------------------------------
  -- Only members who hold finance access are ever reminded or escalated to: the request's SGA
  -- contact, and holders of the escalation positions who also have finance access. Closed and
  -- archived requests are skipped. Overdue is the day after the due date; stalled is the
  -- Settings number of days since the last status change.
  for r in
    select f.id, f.ref, f.title, f.due_date, f.sga_contact_member_id as contact_id,
           f.due_date + 1 as overdue_since,
           (select m.display_name from public.members m where m.id = f.sga_contact_member_id) as contact_name
    from public.finance_requests f
    where f.closed_at is null and not f.is_archived and f.due_date < v_today
  loop
    v_period := r.due_date::text;
    v_since := to_char(r.due_date, 'FMMon FMDD, YYYY');
    v_url := '/finance/' || r.ref;

    if r.contact_id is not null and private.member_has_finance_access(r.contact_id) then
      if private.send_reminder('reminder', 'finance_request_overdue', 'finance_request', r.id, v_period,
           r.overdue_since, r.contact_id, r.ref || ' is past its due date',
           r.title || '. Was due ' || v_since || '.', v_url) then
        v_fin_overdue := v_fin_overdue + 1;
      end if;
    end if;

    if v_today >= r.overdue_since + v_delay then
      foreach v_who in array v_holders loop
        if private.member_has_finance_access(v_who) then
          if private.send_reminder('escalation', 'escalated', 'finance_request', r.id, v_period,
               r.overdue_since, v_who, 'Escalated: ' || r.ref || ' is past its due date',
               r.title || '. Was due ' || v_since || '. SGA contact: ' || coalesce(r.contact_name, 'none') || '.',
               v_url) then
            v_fin_escalations := v_fin_escalations + 1;
          end if;
        end if;
      end loop;
    end if;
  end loop;

  for r in
    select f.id, f.ref, f.title, f.status_changed_at, f.sga_contact_member_id as contact_id,
           private.local_date(f.status_changed_at) + v_stall_days as stalled_since,
           st.label as status_label
    from public.finance_requests f
    join public.finance_statuses st on st.id = f.status_id
    where f.closed_at is null and not f.is_archived
      and private.local_date(f.status_changed_at) + v_stall_days <= v_today
  loop
    if r.contact_id is not null and private.member_has_finance_access(r.contact_id) then
      if private.send_reminder('reminder', 'finance_request_stalled', 'finance_request', r.id,
           'stalled:' || to_char(r.status_changed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
           r.stalled_since, r.contact_id, r.ref || ' has not moved in ' || v_stall_days || ' days',
           r.title || '. In "' || r.status_label || '" since '
             || to_char(private.local_date(r.status_changed_at), 'FMMon FMDD, YYYY') || ' ('
             || (v_today - private.local_date(r.status_changed_at)) || ' days).',
           '/finance/' || r.ref) then
        v_fin_stalled := v_fin_stalled + 1;
      end if;
    end if;
  end loop;

  -- Finance reminders count with the others, so the job's result keeps its shape.
  v_reminders := v_reminders + v_fin_overdue + v_fin_stalled;
  v_escalations := v_escalations + v_fin_escalations;
  return jsonb_build_object('today', v_today, 'reminders', v_reminders, 'escalations', v_escalations,
                            'due_soon', v_due_soon);
end
$$;

