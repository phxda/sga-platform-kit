-- Task 16.9 (D13): what closing an initiative does to its open work.
--   1. Entering a discontinued status cancels the initiative's open next actions, by any route
--      (Abandon, the status field, the kanban, a progress update). Reopening restores nothing.
--   2. A blocker on a completed or abandoned initiative stays on the record but no longer
--      counts as unresolved: the blockers_open metric and the report builder's open_blockers.

-- Definer: whoever may abandon an initiative may not be able to edit every next action on it.
create function private.cancel_open_tasks()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select s.kind from public.initiative_statuses s where s.id = new.status_id) = 'discontinued'
     and (select s.kind from public.initiative_statuses s where s.id = old.status_id) <> 'discontinued' then
    update public.tasks set status = 'cancelled' where initiative_id = new.id and status = 'open';
  end if;
  return null;
end
$$;
revoke execute on function private.cancel_open_tasks() from public, anon, authenticated;

create trigger initiatives_cancel_tasks after update of status_id on public.initiatives
  for each row when (old.status_id is distinct from new.status_id)
  execute function private.cancel_open_tasks();

-- One condition changes in each of two long functions (20261031000025_metrics.sql and
-- 20261031000030_report_builder.sql), so it is replaced in place; the migration stops if the
-- text it expects is not there exactly once.
do $do$
declare
  r record;
  v_def text;
begin
  for r in select * from (values
    ('public.metrics(jsonb, jsonb, text[], timestamptz)'::regprocedure,
     $a$where b.initiative_id = any (v_ini) and b.resolved_at is null;$a$,
     $b$where b.initiative_id = any (v_ini) and b.resolved_at is null
      and exists (
        select 1 from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
        where i.id = b.initiative_id and s.kind not in ('done', 'discontinued'));$b$),
    ('private.report_catalog()'::regprocedure,
     $a$where b.initiative_id = r.id and b.resolved_at is null order by b.id)$a$,
     $b$where b.initiative_id = r.id and b.resolved_at is null
         and (select s.kind not in ('done', 'discontinued') from public.initiative_statuses s where s.id = r.status_id)
         order by b.id)$b$)
  ) as t (fn, old_text, new_text)
  loop
    v_def := pg_get_functiondef(r.fn);
    if (length(v_def) - length(replace(v_def, r.old_text, ''))) <> length(r.old_text) then
      raise exception 'Expected text not found once in %', r.fn;
    end if;
    execute replace(v_def, r.old_text, r.new_text);
  end loop;
end
$do$;
