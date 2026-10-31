-- Task 6.4: who may generate a committee report (D4). public.committee_report_metrics (task
-- 6.1) computed the numbers for any caller; the report is capability-gated, so the function
-- now raises unless private.can_view_committee_report(committee): Leadership for any
-- committee, a Committee Lead for their own. The computation moves, unchanged, to
-- private.committee_report_core; the public function checks and delegates. Both stay
-- security invoker, so row security still decides which records are counted.

alter function public.committee_report_metrics(uuid, jsonb, timestamptz) set schema private;
alter function private.committee_report_metrics(uuid, jsonb, timestamptz) rename to committee_report_core;

revoke execute on function private.committee_report_core(uuid, jsonb, timestamptz) from public, anon;
grant execute on function private.committee_report_core(uuid, jsonb, timestamptz) to authenticated;

create function public.committee_report_metrics(
  p_committee uuid,
  p_filters jsonb default '{}'::jsonb,
  p_now timestamptz default now()
)
returns table (key text, group_key text, value numeric, ids uuid[])
language plpgsql stable
set search_path = ''
as $$
begin
  if p_committee is null then
    raise exception 'Choose a committee.' using errcode = '22023';
  end if;
  if not private.can_view_committee_report(p_committee) then
    raise exception 'You cannot generate this committee''s report.' using errcode = '42501';
  end if;
  return query select * from private.committee_report_core(p_committee, p_filters, p_now);
end
$$;

revoke execute on function public.committee_report_metrics(uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.committee_report_metrics(uuid, jsonb, timestamptz) to authenticated;
