-- =====================================================================================
-- Task 15.1: Leadership can remove minutes (SGA decision, 2026-11-06).
--
-- A set of minutes uploaded by mistake can be removed by Leadership (`edit_any_record`),
-- and nobody else. public.remove_minutes deletes, in one transaction:
--   * the meeting_minutes row and its suggestions (pending and decided; cascade),
--   * the minutes' documents row, if the minutes came from a file, and the record links
--     that attached that document to other records.
-- Tasks and initiatives already made from accepted suggestions are left alone: they never
-- referenced the minutes row, and the line "From the <committee> minutes of <date>" written
-- into their details/notes stays as plain text.
--
-- The removal is written to the audit log (entity type 'minutes', visible to `administer`).
-- The function returns the stored file's object path, so the Server Action can remove the
-- object from Storage (Storage objects are deleted through the Storage API, never by SQL).
-- Security definer because no client holds delete on these tables; the check is explicit.
-- =====================================================================================

alter table public.audit_log drop constraint audit_log_entity_type_check;
alter table public.audit_log add constraint audit_log_entity_type_check
  check (entity_type in ('initiative', 'communication', 'member', 'position', 'finance_request', 'minutes'));

alter policy audit_log_select_reader on public.audit_log
  using (
    (entity_type in ('initiative', 'communication') and (select private.has_capability('view_records')))
    or (entity_type in ('member', 'position', 'minutes') and (select private.has_capability('administer')))
    or (entity_type = 'finance_request' and (select private.has_capability('finance_access')))
  );

create function public.remove_minutes(p_minutes_id uuid)
returns table (storage_path text)
language plpgsql security definer
set search_path = ''
as $$
declare
  m public.meeting_minutes;
  v_path text;
  v_total integer;
  v_accepted integer;
begin
  if not private.has_capability('edit_any_record') or private.current_member_id() is null then
    raise exception 'Only Leadership can remove minutes.' using errcode = '42501', hint = 'show';
  end if;
  select * into m from public.meeting_minutes x where x.id = p_minutes_id for update;
  if not found then
    raise exception 'Those minutes weren''t found.' using errcode = 'P0002', hint = 'show';
  end if;

  select count(*), count(*) filter (where s.status = 'accepted')
    into v_total, v_accepted
    from public.minutes_suggestions s where s.minutes_id = m.id;

  if m.document_id is not null then
    select d.storage_path into v_path from public.documents d where d.id = m.document_id;
    delete from public.record_links l
     where (l.a_type = 'document' and l.a_id = m.document_id)
        or (l.b_type = 'document' and l.b_id = m.document_id);
  end if;

  -- Suggestions go with the minutes (on delete cascade); the documents row has to wait for
  -- the minutes row that points at it.
  delete from public.meeting_minutes x where x.id = m.id;
  if m.document_id is not null then
    delete from public.documents d where d.id = m.document_id;
  end if;

  insert into public.audit_log (entity_type, entity_id, table_name, row_id, action, old_value, old_display, actor_id)
  values ('minutes', m.id, 'meeting_minutes', m.id, 'delete',
          jsonb_build_object(
            'title', m.title,
            'committee_id', m.committee_id,
            'meeting_date', m.meeting_date,
            'source', case when m.document_id is null then 'pasted text' else 'file' end,
            'suggestions', v_total,
            'accepted', v_accepted,
            'uploaded_by', m.uploaded_by),
          m.title, private.current_member_id());

  storage_path := v_path;
  return next;
end
$$;

revoke execute on function public.remove_minutes(uuid) from public, anon;
grant execute on function public.remove_minutes(uuid) to authenticated;
