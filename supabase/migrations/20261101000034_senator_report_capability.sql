-- Task 10.1: the end-to-end permission suite found that public.senator_report_metrics let any
-- member generate their own report. The access matrix (ARCHITECTURE.md 5.2) gives the own
-- Senator report to the Senator tier and up (`own_senator_report`); a Viewer or Executive
-- reached it through /api/export/csv/report. The function now requires that capability for
-- the caller's own id (Leadership still reads anyone's, through `committee_report_any`).
create or replace function public.senator_report_metrics(
  p_member uuid,
  p_filters jsonb default '{}'::jsonb,
  p_now timestamptz default now()
)
returns table (key text, group_key text, value numeric, ids uuid[])
language plpgsql stable
set search_path = ''
as $$
begin
  if p_member is null then
    raise exception 'Choose a member.' using errcode = '22023';
  end if;
  if not (
    private.has_capability('committee_report_any')
    or (p_member = private.current_member_id() and private.has_capability('own_senator_report'))
  ) then
    raise exception 'You cannot generate this member''s report.' using errcode = '42501';
  end if;
  return query select * from private.senator_report_core(p_member, p_filters, p_now);
end
$$;

revoke execute on function public.senator_report_metrics(uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.senator_report_metrics(uuid, jsonb, timestamptz) to authenticated;
