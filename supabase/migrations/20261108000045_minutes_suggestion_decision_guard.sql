-- Task 12.R: a suggestion can only be accepted through public.accept_minutes_suggestion.
--
-- Task 12.1 let clients update status, created_task_id and created_initiative_id directly,
-- so a member who reads the minutes could mark a suggestion accepted without anything
-- being created, or link it to any task or initiative. Now clients keep only the status
-- column, and a trigger lets them move it to 'rejected' and nowhere else. Accepting and
-- the created_* links go through a security definer helper, called from the (invoker)
-- accept function after its own checks, which are repeated in the helper.

revoke update (status, created_task_id, created_initiative_id)
  on public.minutes_suggestions from authenticated;
grant update (status) on public.minutes_suggestions to authenticated;

create function private.minutes_suggestion_client_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- current_user is the caller's role for a direct update, and the function owner inside
  -- the security definer helper below.
  if current_user in ('authenticated', 'anon') and new.status is distinct from old.status
     and new.status <> 'rejected' then
    raise exception 'A suggestion is accepted by creating its record' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger minutes_suggestions_client_guard before update on public.minutes_suggestions
  for each row execute function private.minutes_suggestion_client_guard();

create function private.mark_minutes_suggestion_accepted(
  p_suggestion_id uuid,
  p_task_id uuid,
  p_initiative_id uuid,
  p_edit jsonb
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.minutes_suggestions;
begin
  select * into s from public.minutes_suggestions m where m.id = p_suggestion_id;
  if not found or s.status <> 'pending'
     or not private.has_capability('log_records')
     or not private.can_read_minutes(s.minutes_id) then
    raise exception 'That suggestion can''t be accepted.' using errcode = '42501';
  end if;
  if s.kind = 'task' then
    if p_task_id is null or p_initiative_id is not null
       or not exists (select 1 from public.tasks t where t.id = p_task_id) then
      raise exception 'A task suggestion links a task.' using errcode = '22023';
    end if;
  elsif p_initiative_id is null or p_task_id is not null
        or not exists (select 1 from public.initiatives i where i.id = p_initiative_id) then
    raise exception 'An initiative suggestion links an initiative.' using errcode = '22023';
  end if;
  update public.minutes_suggestions m
  set status = 'accepted', created_task_id = p_task_id, created_initiative_id = p_initiative_id,
      title = coalesce(nullif(btrim(p_edit ->> 'title'), ''), m.title),
      description = coalesce(p_edit ->> 'description', m.description),
      proposed_owner_member_id = coalesce(nullif(p_edit ->> 'owner_member_id', '')::uuid, m.proposed_owner_member_id),
      proposed_due_date = coalesce(nullif(p_edit ->> 'due_date', '')::date, m.proposed_due_date)
  where m.id = s.id;
end
$$;
revoke execute on function private.mark_minutes_suggestion_accepted(uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function private.mark_minutes_suggestion_accepted(uuid, uuid, uuid, jsonb) to authenticated;

create or replace function public.accept_minutes_suggestion(
  p_suggestion_id uuid,
  p_edit jsonb,
  p_record jsonb
)
returns table (kind text, id uuid, ref text)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  s public.minutes_suggestions;
  v_id uuid;
  v_ref text;
begin
  select * into s from public.minutes_suggestions m where m.id = p_suggestion_id;
  if not found then
    raise exception 'That suggestion wasn''t found.' using errcode = 'P0002', hint = 'show';
  end if;
  if s.status <> 'pending' then
    raise exception 'That suggestion has already been decided.' using errcode = '22023', hint = 'show';
  end if;
  -- Lock it so two people accepting at once create one record, not two. The update policy
  -- only lets a person who may decide it through.
  perform 1 from public.minutes_suggestions m
  where m.id = s.id and m.status = 'pending' for update;
  if not found then
    raise exception 'That suggestion has already been decided, or you can''t decide it.'
      using errcode = '22023', hint = 'show';
  end if;
  if jsonb_typeof(p_record) is distinct from 'object' then
    raise exception 'Record details are required' using errcode = '22023';
  end if;

  if s.kind = 'task' then
    insert into public.tasks (title, details, owner_id, due_date)
    values (p_record ->> 'title', nullif(btrim(coalesce(p_record ->> 'details', '')), ''),
            (p_record ->> 'owner_id')::uuid, (p_record ->> 'due_date')::date)
    returning tasks.id, tasks.ref into v_id, v_ref;
    perform private.mark_minutes_suggestion_accepted(s.id, v_id, null, p_edit);
  else
    select c.id, c.ref into v_id, v_ref from public.create_initiative(p_record) c;
    perform private.mark_minutes_suggestion_accepted(s.id, null, v_id, p_edit);
  end if;

  kind := s.kind::text;
  id := v_id;
  ref := v_ref;
  return next;
end
$$;
