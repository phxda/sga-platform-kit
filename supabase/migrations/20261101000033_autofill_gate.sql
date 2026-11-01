-- Task 9.1: autofill. Anyone who may log a record needs to know whether autofill is on and
-- how many calls this month has used (to refuse past the limit), but the Settings usage
-- function is Leadership-only. This returns just those three numbers, nothing else.

create function public.autofill_gate()
returns table (enabled boolean, monthly_limit integer, calls bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.has_capability('log_records') then
    raise exception 'You do not have permission to log records.' using errcode = '42501';
  end if;
  return query
    select s.autofill_enabled,
           s.autofill_monthly_limit,
           (select count(*)
              from public.autofill_calls c
             where date_trunc('month', c.created_at at time zone private.app_time_zone())
                 = date_trunc('month', now() at time zone private.app_time_zone()))::bigint
      from public.settings s
     where s.id;
end
$$;

revoke execute on function public.autofill_gate() from public, anon;
grant execute on function public.autofill_gate() to authenticated;
