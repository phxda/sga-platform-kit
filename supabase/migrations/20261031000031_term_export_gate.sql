-- Task 7.3: the end-of-term export is for Leadership (ARCHITECTURE.md 5 and 13). The export
-- itself reads every table under the caller's session, so row security already bounds each
-- file; this gate makes the refusal explicit in the database as well, so the route handler
-- (403) and a direct RPC call agree and a member who is not Leadership never gets a partial
-- package that looks complete.

create function public.term_export_gate()
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if not private.has_capability('administer') then
    raise exception 'The end-of-term export is for Leadership.'
      using errcode = '42501';
  end if;
end
$$;

revoke execute on function public.term_export_gate() from public, anon;
grant execute on function public.term_export_gate() to authenticated;
