-- =====================================================================================
-- Task 3.7: the initiative page's "Post update" composer (ARCHITECTURE.md 6.4).
--
-- post_progress_update(p jsonb) saves one update in one transaction: the progress update
-- row, the initiative's new progress summary, an optional status change (with the outcome
-- and explanation a closed status needs) and an optional next-action task.
--
-- Security invoker, like update_initiative: row security decides who may post (editors of
-- the initiative, section 5.3), the outcome rule raises SG001, and the abandon guard, which
-- checks every request that carries a user's JWT, raises SG008 when someone without abandon
-- rights moves the initiative into or out of a discontinued status (D7). The function adds
-- no rights of its own.
--
-- Payload:
--   { "initiative_id": uuid, "body": text,
--     "status_id"?: uuid, "outcome_id"?: uuid, "outcome_explanation"?: text,
--     "next_action"?: { "title": text, "owner_id": uuid, "due_date": "YYYY-MM-DD" } }
-- =====================================================================================

create function public.post_progress_update(p jsonb)
returns table (id uuid, ref text, update_id uuid, task_id uuid)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_body text;
  v_status uuid;
  v_current uuid;
  v_changed uuid;
  v_ref text;
  v_update uuid;
  v_task uuid;
begin
  if jsonb_typeof(p) is distinct from 'object' or nullif(p->>'initiative_id', '') is null then
    raise exception 'Initiative details are required' using errcode = '22023';
  end if;
  v_id := (p->>'initiative_id')::uuid;
  v_body := btrim(coalesce(p->>'body', ''));
  v_status := nullif(p->>'status_id', '')::uuid;

  if v_body = '' then
    raise exception 'Write what changed.' using errcode = '22023', hint = 'show';
  end if;

  select i.status_id into v_current from public.initiatives i where i.id = v_id;
  if not found then
    raise exception 'That initiative wasn''t found.' using errcode = 'P0002', hint = 'show';
  end if;
  if v_status is not null and v_status <> v_current then
    v_changed := v_status;
  end if;

  update public.initiatives i
  set progress_summary = v_body,
      status_id = coalesce(v_changed, i.status_id),
      outcome_id = case
        when v_changed is not null and p ? 'outcome_id' then nullif(p->>'outcome_id', '')::uuid
        else i.outcome_id end,
      outcome_explanation = case
        when v_changed is not null and p ? 'outcome_explanation'
          then nullif(btrim(coalesce(p->>'outcome_explanation', '')), '')
        else i.outcome_explanation end
  where i.id = v_id
  returning i.ref into v_ref;

  -- Visible (the select above found it) but not updated: row security said no.
  if v_ref is null then
    raise exception 'You can''t post updates to this initiative.' using errcode = '42501';
  end if;

  insert into public.progress_updates (initiative_id, body, status_id)
  values (v_id, v_body, v_changed)
  returning progress_updates.id into v_update;

  if jsonb_typeof(p->'next_action') = 'object' then
    insert into public.tasks (title, owner_id, due_date, initiative_id)
    values (
      btrim(p->'next_action'->>'title'),
      (p->'next_action'->>'owner_id')::uuid,
      (p->'next_action'->>'due_date')::date,
      v_id
    )
    returning tasks.id into v_task;
  end if;

  return query select v_id, v_ref, v_update, v_task;
end
$$;

revoke execute on function public.post_progress_update(jsonb) from public, anon;
grant execute on function public.post_progress_update(jsonb) to authenticated;
