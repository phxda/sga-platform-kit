-- =====================================================================================
-- Task 12.2: reviewing minutes and accepting what was found in them.
--
-- 1. public.similar_open_records(titles): for each proposed title, the open initiatives and
--    open tasks whose title is a close trigram match, so the review screen can warn about
--    likely duplicates. Security invoker: row security decides what the caller can see, so
--    a warning never names a record its page would hide.
-- 2. public.accept_minutes_suggestion(suggestion, edit, record): creates the task or the
--    initiative and marks the suggestion accepted in one transaction, so a failure leaves
--    the suggestion pending and nothing created. The initiative goes through
--    public.create_initiative, the same function the normal create flow calls, and the
--    audit triggers on initiatives write its changelog as they do for any new initiative.
--    Security invoker throughout: the caller needs the right to create that kind of record
--    and to decide the suggestion, exactly as through the screens.
-- =====================================================================================

create index tasks_title_trgm on public.tasks using gin (title extensions.gin_trgm_ops);

create function public.similar_open_records(p_titles text[])
returns table (
  idx integer,
  record_type text,
  id uuid,
  ref text,
  title text,
  status_label text,
  score real
)
language plpgsql stable
set search_path = ''
set pg_trgm.similarity_threshold = '0.45'
as $$
#variable_conflict use_column
begin
  if p_titles is null or coalesce(array_length(p_titles, 1), 0) > 100 then
    raise exception 'Give up to 100 titles' using errcode = '22023';
  end if;
  return query
  select t.ord::integer, y.record_type, y.id, y.ref, y.title, y.status_label, y.score
  from unnest(p_titles) with ordinality as t(q, ord)
  cross join lateral (
    select z.record_type, z.id, z.ref, z.title, z.status_label, z.score
    from (
      select 'initiative'::text as record_type, i.id, i.ref, i.title, s.label as status_label,
             extensions.similarity(t.q, i.title) as score
      from public.initiatives i
      join public.initiative_statuses s on s.id = i.status_id
      where i.closed_at is null and t.q operator(extensions.%) i.title
      union all
      select 'task'::text, k.id, k.ref, k.title, 'Open'::text,
             extensions.similarity(t.q, k.title)
      from public.tasks k
      where k.status = 'open' and t.q operator(extensions.%) k.title
    ) z
    order by z.score desc, z.ref
    limit 3
  ) y
  where length(btrim(t.q)) >= 3
  order by t.ord, y.score desc;
end
$$;

revoke execute on function public.similar_open_records(text[]) from public, anon;
grant execute on function public.similar_open_records(text[]) to authenticated;


-- p_edit: {title, description, owner_member_id, due_date}, what the reviewer settled on
-- (any may be null). p_record: for a task {title, details, owner_id, due_date}; for an
-- initiative the payload of public.create_initiative.
create function public.accept_minutes_suggestion(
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
    update public.minutes_suggestions m
    set status = 'accepted', created_task_id = v_id,
        title = coalesce(nullif(btrim(p_edit ->> 'title'), ''), m.title),
        description = coalesce(p_edit ->> 'description', m.description),
        proposed_owner_member_id = coalesce(nullif(p_edit ->> 'owner_member_id', '')::uuid, m.proposed_owner_member_id),
        proposed_due_date = coalesce(nullif(p_edit ->> 'due_date', '')::date, m.proposed_due_date)
    where m.id = s.id;
  else
    select c.id, c.ref into v_id, v_ref from public.create_initiative(p_record) c;
    update public.minutes_suggestions m
    set status = 'accepted', created_initiative_id = v_id,
        title = coalesce(nullif(btrim(p_edit ->> 'title'), ''), m.title),
        description = coalesce(p_edit ->> 'description', m.description),
        proposed_owner_member_id = coalesce(nullif(p_edit ->> 'owner_member_id', '')::uuid, m.proposed_owner_member_id),
        proposed_due_date = coalesce(nullif(p_edit ->> 'due_date', '')::date, m.proposed_due_date)
    where m.id = s.id;
  end if;

  kind := s.kind::text;
  id := v_id;
  ref := v_ref;
  return next;
end
$$;

revoke execute on function public.accept_minutes_suggestion(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.accept_minutes_suggestion(uuid, jsonb, jsonb) to authenticated;
