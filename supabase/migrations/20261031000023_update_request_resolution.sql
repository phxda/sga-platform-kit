-- =====================================================================================
-- Task 5.3: an update request is resolved by the next progress update (ARCHITECTURE.md 3.5).
--
-- When a progress update is posted on an initiative, every pending update request on that
-- initiative is resolved by it: resolved_at is set and resolved_by_update_id points at the
-- update. Requests on other initiatives are untouched.
--
-- Idempotent: only pending rows (resolved_at is null) are touched, so a later post finds
-- nothing to do and changes nothing already resolved.
--
-- Security definer, because clients have no update grant on update_requests (the trigger is
-- the only writer of resolved_at). It sets search_path to '' and fully qualifies names.
-- Notifications are not sent here: the update_requested notification fires on insert (5.1).
-- =====================================================================================

create or replace function private.resolve_update_requests()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.update_requests r
  set resolved_at = now(),
      resolved_by_update_id = new.id
  where r.initiative_id = new.initiative_id
    and r.resolved_at is null;
  return null;
end
$$;

drop trigger if exists progress_updates_resolve_requests on public.progress_updates;
create trigger progress_updates_resolve_requests
  after insert on public.progress_updates
  for each row execute function private.resolve_update_requests();
