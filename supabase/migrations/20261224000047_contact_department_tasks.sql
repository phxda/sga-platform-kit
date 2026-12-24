-- Task 16.5 (D12): a next action can belong to a contact or a department. It is then read by
-- everyone who can read that record, as on initiatives and communications. Who may edit it is
-- unchanged: its owner, its creator and Leadership.

alter table public.tasks add column contact_id uuid references public.contacts (id);
alter table public.tasks add column department_id uuid references public.departments (id);
create index tasks_contact on public.tasks (contact_id) where contact_id is not null;
create index tasks_department on public.tasks (department_id) where department_id is not null;

grant insert (contact_id, department_id) on public.tasks to authenticated;
grant update (contact_id, department_id) on public.tasks to authenticated;

alter policy tasks_select_visible on public.tasks
  using (
    owner_id = (select private.current_member_id())
    or created_by = (select private.current_member_id())
    or (select private.has_capability('view_all_calendars'))
    or ((initiative_id is not null or communication_id is not null
         or contact_id is not null or department_id is not null)
        and (select private.has_capability('view_records')))
  );

-- As before (20261031000025_metrics.sql), plus the direct links: the department filter also
-- matches a task on the department or on one of its contacts, the contact filter one on the contact.
create or replace function public.filter_tasks(
  p_filters jsonb default '{}'::jsonb,
  p_extra jsonb default '{}'::jsonb
)
returns setof public.tasks
language plpgsql stable
set search_path = ''
as $$
declare
  f private.filters := private.parse_filters(p_filters);
  -- Any date: the linked record only has to match the other dimension.
  v_any constant jsonb := '{"from": "-infinity", "to": "infinity"}';
  v_status public.task_status[] := '{}';
  v_due_from date;
  v_due_to date;
  v_ini_committee uuid[] := '{}';
  v_com_committee uuid[] := '{}';
  v_ini_department uuid[] := '{}';
  v_com_department uuid[] := '{}';
  v_ini_contact uuid[] := '{}';
  v_com_contact uuid[] := '{}';
begin
  p_extra := case when jsonb_typeof(p_extra) = 'object' then p_extra else '{}'::jsonb end;
  if jsonb_typeof(p_extra -> 'status') = 'array' then
    v_status := array(
      select e.value::public.task_status
      from jsonb_array_elements_text(p_extra -> 'status') e
      where e.value in ('open', 'done', 'cancelled'));
  end if;
  v_due_from := nullif(p_extra ->> 'due_from', '')::date;
  v_due_to := nullif(p_extra ->> 'due_to', '')::date;

  if cardinality(f.committee) > 0 then
    v_ini_committee := array(select i.id from public.filter_initiatives(
      v_any || jsonb_build_object('committee', to_jsonb(f.committee))) i);
    v_com_committee := array(select c.id from public.filter_communications(
      v_any || jsonb_build_object('committee', to_jsonb(f.committee))) c);
  end if;
  if cardinality(f.department) > 0 then
    v_ini_department := array(select i.id from public.filter_initiatives(
      v_any || jsonb_build_object('department', to_jsonb(f.department))) i);
    v_com_department := array(select c.id from public.filter_communications(
      v_any || jsonb_build_object('department', to_jsonb(f.department))) c);
  end if;
  if cardinality(f.contact) > 0 then
    v_ini_contact := array(select i.id from public.filter_initiatives(
      v_any || jsonb_build_object('contact', to_jsonb(f.contact))) i);
    v_com_contact := array(select c.id from public.filter_communications(
      v_any || jsonb_build_object('contact', to_jsonb(f.contact))) c);
  end if;

  return query
  select t.*
  from public.tasks t
  where
    private.local_date(t.created_at) <= f.period_to
    and (t.closed_at is null or private.local_date(t.closed_at) >= f.period_from)
    and (cardinality(v_status) = 0 or t.status = any (v_status))
    and (v_due_from is null or t.due_date >= v_due_from)
    and (v_due_to is null or t.due_date <= v_due_to)
    and (cardinality(f.member) = 0 or t.owner_id = any (f.member))
    and (cardinality(f.committee) = 0
      or t.initiative_id = any (v_ini_committee)
      or t.communication_id = any (v_com_committee)
      or exists (
        select 1 from public.member_affiliations ma
        where ma.member_id = t.owner_id and ma.committee_id = any (f.committee)
          and ma.starts_at <= now() and (ma.ends_at is null or ma.ends_at > now())))
    and (cardinality(f.department) = 0
      or t.initiative_id = any (v_ini_department)
      or t.communication_id = any (v_com_department)
      or t.department_id = any (f.department)
      or exists (
        select 1 from public.contacts k
        where k.id = t.contact_id and k.department_id = any (f.department)))
    and (cardinality(f.contact) = 0
      or t.initiative_id = any (v_ini_contact)
      or t.communication_id = any (v_com_contact)
      or t.contact_id = any (f.contact));
end
$$;
