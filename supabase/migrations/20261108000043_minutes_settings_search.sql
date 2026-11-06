-- =====================================================================================
-- Task 12.3: minutes in Settings and global search.
--
-- 1. settings.minutes_enabled: an optional switch that turns minutes processing off while
--    autofill stays on. Minutes still need the shared autofill switch (and key and monthly
--    limit), so the minutes gate is "autofill on AND minutes on".
-- 2. public.minutes_gate(): the same three numbers as autofill_gate(), with that combined
--    switch, for anyone who may log records.
-- 3. public.ai_usage_this_month(): this month's calls split by feature, Leadership only.
-- 4. public.search_minutes(): global search over minutes the caller may read. Security
--    invoker, so row security bounds it; the explicit can_read_minutes check makes the
--    refusal visible rather than relying on policies alone.
-- =====================================================================================

alter table public.settings add column minutes_enabled boolean not null default true;
grant update (minutes_enabled) on public.settings to authenticated;

create function public.minutes_gate()
returns table (enabled boolean, monthly_limit integer, calls bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.has_capability('log_records') then
    raise exception 'You do not have permission to log records.' using errcode = '42501';
  end if;
  return query
    select (s.autofill_enabled and s.minutes_enabled),
           s.autofill_monthly_limit,
           (select count(*)
              from public.autofill_calls c
             where date_trunc('month', c.created_at at time zone private.app_time_zone())
                 = date_trunc('month', now() at time zone private.app_time_zone()))::bigint
      from public.settings s
     where s.id;
end
$$;
revoke execute on function public.minutes_gate() from public, anon;
grant execute on function public.minutes_gate() to authenticated;

create function public.ai_usage_this_month()
returns table (autofill_calls bigint, minutes_calls bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.require_administer();
  return query
    select count(*) filter (where c.feature = 'autofill')::bigint,
           count(*) filter (where c.feature = 'minutes')::bigint
      from public.autofill_calls c
     where date_trunc('month', c.created_at at time zone private.app_time_zone())
         = date_trunc('month', now() at time zone private.app_time_zone());
end
$$;
revoke execute on function public.ai_usage_this_month() from public, anon;
grant execute on function public.ai_usage_this_month() to authenticated;

create function public.search_minutes(p_query text, p_limit int default 8)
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
as $$
declare
  v_q text := left(btrim(coalesce(p_query, '')), 120);
  v_esc text;
  v_limit int := least(greatest(coalesce(p_limit, 8), 1), 25);
begin
  if length(v_q) < 2 or private.current_member_id() is null then
    return;
  end if;
  v_esc := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
  select 'minutes'::text, m.id, null::text, m.title,
         concat_ws(' · ', c.name, to_char(m.meeting_date, 'Mon FMDD, YYYY')),
         '/minutes/' || m.id::text,
         (case when m.title ilike v_esc || '%' escape '\' then 1.0 else 0.6 end)::real,
         (case m.status when 'needs_review' then 'attention' else 'done' end)::public.status_kind,
         (case m.status when 'needs_review' then 'Needs review' else 'Reviewed' end)::text,
         false
  from public.meeting_minutes m
  join public.committees c on c.id = m.committee_id
  where private.can_read_minutes(m.id)
    and (m.title ilike '%' || v_esc || '%' escape '\'
      or c.name ilike '%' || v_esc || '%' escape '\'
      or exists (select 1 from public.minutes_suggestions s
                 where s.minutes_id = m.id and s.title ilike '%' || v_esc || '%' escape '\'))
  order by 7 desc, m.meeting_date desc
  limit v_limit;
end
$$;
revoke execute on function public.search_minutes(text, int) from public, anon;
grant execute on function public.search_minutes(text, int) to authenticated;
