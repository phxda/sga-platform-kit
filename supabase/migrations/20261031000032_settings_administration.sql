-- Task 8.1: Settings and administration. Helpers for the Settings screens that plain
-- table writes cannot do: how many records use each list entry, moving records from one
-- entry to another before it is removed, and this month's autofill usage. Everything else
-- (settings, positions, assignments, escalation recipients) is written under the existing
-- Leadership-only policies.

create function private.require_administer()
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if not private.has_capability('administer') then
    raise exception 'Settings are for Leadership.' using errcode = '42501';
  end if;
end
$$;

-- Records using each entry of a list (an entry with no records is absent from the result).
create function public.config_list_usage(p_list text)
returns table (id uuid, uses bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.require_administer();
  if p_list not in ('initiative_statuses', 'outcomes', 'categories', 'communication_channels', 'communication_statuses') then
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
    else null end;
end
$$;

-- Moves every record from one entry to another (same list). Returns how many rows changed.
create function public.reassign_config_entry(p_list text, p_from uuid, p_to uuid)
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
  if p_list not in ('initiative_statuses', 'outcomes', 'categories', 'communication_channels', 'communication_statuses') then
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
  else
    update public.communications set status_id = p_to where status_id = p_from;
    get diagnostics v_n = row_count; v_count := v_count + v_n;
  end if;
  return v_count;
end
$$;

-- This calendar month's autofill calls, in SGA's time zone (D11). Leadership only.
create function public.autofill_usage_this_month()
returns table (calls bigint, succeeded bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.require_administer();
  return query
    select count(*)::bigint, count(*) filter (where c.succeeded)::bigint
      from public.autofill_calls c
     where date_trunc('month', c.created_at at time zone private.app_time_zone())
         = date_trunc('month', now() at time zone private.app_time_zone());
end
$$;

revoke execute on function private.require_administer() from public, anon, authenticated;
revoke execute on function
  public.config_list_usage(text),
  public.reassign_config_entry(text, uuid, uuid),
  public.autofill_usage_this_month()
from public, anon;
grant execute on function
  public.config_list_usage(text),
  public.reassign_config_entry(text, uuid, uuid),
  public.autofill_usage_this_month()
to authenticated;
