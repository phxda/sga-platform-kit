-- =====================================================================================
-- Task 3.13: related-record suggestions while logging a communication.
--
-- public.related_suggestions(subject, summary, contact, department) returns, in one round
-- trip, initiatives and earlier communications the person logging might want to link:
--   * similar: pg_trgm word similarity of the typed subject and summary against initiative
--     title and description and against earlier communication subject and summary
--     (threshold 0.5, strongest first);
--   * linked: open initiatives already linked to the chosen contact or department, or to a
--     communication with them (shown even when the text matches nothing).
-- Security invoker: row security decides what the caller can see, so a suggestion never
-- reveals a record its page would not. Result: { "initiatives": [...], "communications": [...] }.
--
-- Indexes: initiatives.title and communications.subject / summary already have trigram GIN
-- indexes (task 0.x); initiatives.description gets one here. The `<%` operator is what lets
-- the planner use them; the function-level setting fixes its threshold.
-- =====================================================================================

create index initiatives_description_trgm
  on public.initiatives using gin (description extensions.gin_trgm_ops);

create function public.related_suggestions(
  p_subject text default '',
  p_summary text default '',
  p_contact_id uuid default null,
  p_department_id uuid default null
)
returns jsonb
language plpgsql stable
set search_path = ''
set pg_trgm.word_similarity_threshold = '0.5'
as $$
declare
  c_limit constant int := 4;
  v_subject text := left(btrim(coalesce(p_subject, '')), 200);
  v_summary text := left(btrim(coalesce(p_summary, '')), 600);
  v_dep uuid := p_department_id;
  v_initiatives jsonb;
  v_communications jsonb;
begin
  if v_dep is null and p_contact_id is not null then
    select k.department_id into v_dep from public.contacts k where k.id = p_contact_id;
  end if;

  with sim as (
    select i.id,
           greatest(
             extensions.word_similarity(v_subject, i.title),
             extensions.word_similarity(v_subject, i.description),
             extensions.word_similarity(v_summary, i.title) * 0.9,
             extensions.word_similarity(v_summary, i.description) * 0.9
           ) as score
    from public.initiatives i
    where length(v_subject) >= 3 and v_subject operator(extensions.<%) i.title
       or length(v_subject) >= 3 and v_subject operator(extensions.<%) i.description
       or length(v_summary) >= 3 and v_summary operator(extensions.<%) i.title
       or length(v_summary) >= 3 and v_summary operator(extensions.<%) i.description
  ),
  linked as (
    select l.linked_id as id
    from public.record_links_both l
    where l.linked_type = 'initiative'
      and ((l.record_type = 'contact' and l.record_id = p_contact_id)
        or (l.record_type = 'department' and l.record_id = v_dep))
    union
    select l.linked_id
    from public.record_links_both l
    join public.communications c on c.id = l.record_id
    where l.record_type = 'communication' and l.linked_type = 'initiative'
      and (c.contact_id = p_contact_id or c.department_id = v_dep)
  ),
  picked as (
    select i.id, s.score, (lk.id is not null) as is_linked
    from public.initiatives i
    left join sim s on s.id = i.id
    left join linked lk on lk.id = i.id
    where s.id is not null or (lk.id is not null and i.closed_at is null)
  ),
  ranked as (
    select p.*, row_number() over (
             order by (p.score is not null) desc, p.score desc nulls last, i.updated_at desc, i.ref) as rn
    from picked p join public.initiatives i on i.id = p.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'ref', i.ref, 'title', i.title,
           'statusLabel', st.label, 'statusKind', st.kind,
           'reason', case when r.score is not null then 'similar' else 'linked' end,
           'also', case when r.score is not null and r.is_linked then 'linked' end)
         order by r.rn), '[]'::jsonb)
    into v_initiatives
  from ranked r
  join public.initiatives i on i.id = r.id
  join public.initiative_statuses st on st.id = i.status_id
  where r.rn <= c_limit;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', y.id, 'ref', y.ref, 'title', y.subject, 'occurredAt', y.occurred_at,
           'statusLabel', st.label, 'statusKind', st.kind, 'reason', 'similar')
         order by y.score desc, y.occurred_at desc), '[]'::jsonb)
    into v_communications
  from (
    select z.*, row_number() over (order by z.score desc, z.occurred_at desc) as rn
    from (
      select c.id, c.ref, c.subject, c.occurred_at, c.status_id,
             greatest(
               extensions.word_similarity(v_subject, c.subject),
               extensions.word_similarity(v_subject, c.summary),
               extensions.word_similarity(v_summary, c.subject) * 0.9,
               extensions.word_similarity(v_summary, c.summary) * 0.9) as score
      from public.communications c
      where length(v_subject) >= 3 and v_subject operator(extensions.<%) c.subject
         or length(v_subject) >= 3 and v_subject operator(extensions.<%) c.summary
         or length(v_summary) >= 3 and v_summary operator(extensions.<%) c.subject
         or length(v_summary) >= 3 and v_summary operator(extensions.<%) c.summary
    ) z
  ) y
  join public.communication_statuses st on st.id = y.status_id
  where y.rn <= c_limit;

  return jsonb_build_object('initiatives', v_initiatives, 'communications', v_communications);
end;
$$;

grant execute on function public.related_suggestions(text, text, uuid, uuid) to authenticated;
