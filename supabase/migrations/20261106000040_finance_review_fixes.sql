-- Phase 11 review fixes.
--
-- 1. Reopening a closed request clears its outcome note, so closing it again needs a fresh
--    one (SG010) and a closing action's note becomes the outcome, as the actions log says.
-- 2. Members who can be named as a request's SGA contact: those with finance access.
-- 3. Logging an action is one statement: outcome note, approved amount and the action
--    (which moves the status) succeed or fail together.

-- -------------------------------------------------------------------------------------
-- 1. Reopen clears the outcome
-- -------------------------------------------------------------------------------------

create or replace function private.finance_request_rules()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_closed boolean;
  v_was_closed boolean;
begin
  select private.finance_kind_is_closed(s.kind) into v_closed
    from public.finance_statuses s where s.id = new.status_id;

  -- Leaving a closed status: the old outcome no longer describes the request. A note
  -- written in the same statement as the move is kept.
  if tg_op = 'UPDATE' and new.status_id is distinct from old.status_id and not coalesce(v_closed, false) then
    select private.finance_kind_is_closed(s.kind) into v_was_closed
      from public.finance_statuses s where s.id = old.status_id;
    if coalesce(v_was_closed, false) and new.outcome_note is not distinct from old.outcome_note then
      new.outcome_note := null;
    end if;
  end if;

  if v_closed and coalesce(btrim(new.outcome_note), '') = '' then
    raise exception 'Add an outcome note before closing a finance request'
      using errcode = 'SG010', hint = 'finance_outcome_required';
  end if;

  if tg_op = 'INSERT' then
    new.status_changed_at := coalesce(new.status_changed_at, new.created_at);
    new.closed_at := case when v_closed then coalesce(new.closed_at, new.status_changed_at) end;
  elsif new.status_id is distinct from old.status_id then
    select private.finance_kind_is_closed(s.kind) into v_was_closed
      from public.finance_statuses s where s.id = old.status_id;
    new.status_changed_at := now();
    if v_closed then
      if not coalesce(v_was_closed, false) then
        new.closed_at := now();
      end if;
    else
      new.closed_at := null;
    end if;
  end if;
  return new;
end
$$;

-- -------------------------------------------------------------------------------------
-- 2. Who can be the SGA contact
-- -------------------------------------------------------------------------------------

-- Ids of active members who hold finance access, for the caller who holds it too (empty
-- for everyone else). The contact picker and the create/edit actions both use it.
create function public.finance_contact_member_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select m.id
  from public.members m
  where private.has_capability('finance_access')
    and private.member_has_finance_access(m.id)
$$;
revoke execute on function public.finance_contact_member_ids() from public, anon;
grant execute on function public.finance_contact_member_ids() to authenticated;

-- -------------------------------------------------------------------------------------
-- 3. One atomic write for an action
-- -------------------------------------------------------------------------------------

-- Security invoker: row security and the SG010 guard apply as for direct writes. The
-- outcome note goes on first when the request is being closed (or not moving), so the
-- guard finds it; when the request is reopening it goes on after the move, because
-- leaving a closed status clears the old outcome. All in the caller's transaction.
create function public.record_finance_action(
  p_request uuid,
  p_note text,
  p_occurred_on date default null,
  p_status uuid default null,
  p_outcome_note text default null,
  p_approved_cents integer default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_current uuid;
  v_closing boolean := false;
  v_moves boolean;
begin
  select r.status_id into v_current from public.finance_requests r where r.id = p_request;
  if not found then
    raise exception 'You can''t change that request.' using errcode = '42501';
  end if;
  if p_status is not null then
    select private.finance_kind_is_closed(s.kind) into v_closing
      from public.finance_statuses s where s.id = p_status;
  end if;
  v_moves := p_status is not null and p_status <> v_current;

  if coalesce(btrim(p_outcome_note), '') <> '' and (not v_moves or coalesce(v_closing, false)) then
    update public.finance_requests set outcome_note = p_outcome_note where id = p_request;
  end if;
  if p_approved_cents is not null then
    update public.finance_requests set approved_amount_cents = p_approved_cents where id = p_request;
  end if;

  insert into public.finance_actions (finance_request_id, note, occurred_on, status_id)
    values (p_request, p_note, coalesce(p_occurred_on, private.app_today()), p_status)
    returning id into v_id;

  if coalesce(btrim(p_outcome_note), '') <> '' and v_moves and not coalesce(v_closing, false) then
    update public.finance_requests set outcome_note = p_outcome_note where id = p_request;
  end if;
  return v_id;
end
$$;
revoke execute on function public.record_finance_action(uuid, text, date, uuid, text, integer) from public, anon;
grant execute on function public.record_finance_action(uuid, text, date, uuid, text, integer) to authenticated;
