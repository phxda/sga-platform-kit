-- =====================================================================================
-- Task 4.2: global search (ARCHITECTURE.md section 10).
--
-- public.search(p_query, p_types, p_limit) returns grouped, ranked results the caller may
-- see, in one round trip, for the command palette:
--   * an exact record ID jumps to its record (`INI-0042`, `ini-42`, `ini42`, `com 108`);
--   * names and titles match by prefix, substring and pg_trgm word similarity (0.5 for
--     people, committees, departments and contacts, 0.6 for longer titles), so "Dinning" still
--     finds "Dining Services"; prose (descriptions, summaries) matches
--     through the stored search_vector with websearch_to_tsquery;
--   * members, committees, initiatives, communications, departments, contacts, decisions
--     and documents; at most p_limit rows per type, strongest first.
-- It is `security invoker`, so row security decides what comes back. On top of that:
--   * deactivated and invited members, archived committees, departments, contacts and
--     documents are left out of text matches (an archived directory record still opens by
--     its exact ID);
--   * a document is listed only through a record it is attached to, so an unattached
--     private upload is never listed (RLS already hides it from everyone but its uploader
--     and Leadership, and it has no page to open);
--   * notebook entries are not searched at all: personal entries are owner-only by every
--     route, and shared ones are read in the notebook, so no query can surface them.
--
-- Indexes: every table already has a trigram GIN index on its name or title and a GIN
-- index on search_vector (tasks 0.x); this task adds none.
-- =====================================================================================

-- Loads pg_trgm into this session so the function-level pg_trgm setting below is accepted.
do $$ begin perform extensions.similarity('a', 'a'); end $$;

-- "ini-42", "INI42" or " com 0108 " -> 'INI-0042' / 'COM-0108'; null when it is not a record ID.
create function private.normalize_ref(p_text text)
returns text
language sql immutable
set search_path = ''
as $$
  select case
    when m is not null and upper(m[1]) in ('INI', 'COM', 'DEC', 'CON', 'DEP')
      then upper(m[1]) || '-' || repeat('0', greatest(4 - length(n), 0)) || n
  end
  from (
    select m, regexp_replace(m[2], '^0+(?=\d)', '') as n
    from (select regexp_match(p_text, '^\s*([A-Za-z]{3})\s*-?\s*(\d{1,9})\s*$') as m) y
  ) x
$$;

-- How well a name or title matches the typed text: 1.0 starts with it, 0.9 a word starts
-- with it, 0.7 contains it, otherwise the trigram word similarity (typos).
create function private.name_rank(p_query text, p_escaped text, p_text text)
returns real
language sql stable
set search_path = ''
as $$
  select greatest(
    case
      when p_text ilike p_escaped || '%' escape '\' then 1.0
      when p_text ilike '% ' || p_escaped || '%' escape '\' then 0.9
      when p_text ilike '%' || p_escaped || '%' escape '\' then 0.7
      else 0.0
    end,
    extensions.word_similarity(p_query, p_text)
  )::real
$$;

create function public.search(
  p_query text,
  p_types text[] default null,
  p_limit int default 8
)
returns table (
  record_type text,
  id uuid,
  ref text,
  title text,
  subtitle text,
  url text,
  rank real,
  status_kind public.status_kind,
  status_label text,
  is_exact boolean
)
language plpgsql stable
set search_path = ''
set pg_trgm.word_similarity_threshold = '0.5'
set plan_cache_mode = 'force_custom_plan'
as $$
declare
  v_q text := left(btrim(coalesce(p_query, '')), 120);
  -- % and _ in the typed text match themselves.
  v_esc text;
  v_limit int := least(greatest(coalesce(p_limit, 8), 1), 25);
  v_ref text;
  v_tsq tsquery;
begin
  if length(v_q) < 2 then
    return;
  end if;
  v_esc := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  v_ref := private.normalize_ref(v_q);
  v_tsq := websearch_to_tsquery('english'::regconfig, v_q);

  return query
  -- Exact record IDs ----------------------------------------------------------------
  select 'initiative'::text, i.id, i.ref, i.title,
         st.label, '/initiatives/' || i.ref, 10::real, st.kind, st.label, true
  from public.initiatives i
  join public.initiative_statuses st on st.id = i.status_id
  where v_ref is not null and i.ref = v_ref and (p_types is null or 'initiative' = any (p_types))
  union all
  select 'communication', c.id, c.ref, c.subject,
         to_char(private.local_date(c.occurred_at), 'Mon FMDD, YYYY'), '/communications/' || c.ref, 10::real,
         null::public.status_kind, null::text, true
  from public.communications c
  where v_ref is not null and c.ref = v_ref and (p_types is null or 'communication' = any (p_types))
  union all
  select 'decision', d.id, d.ref, d.title,
         to_char(d.decided_on, 'Mon FMDD, YYYY'), '/decisions/' || d.ref, 10::real,
         null::public.status_kind, null::text, true
  from public.decisions d
  where v_ref is not null and d.ref = v_ref and (p_types is null or 'decision' = any (p_types))
  union all
  select 'contact', k.id, k.ref, k.full_name,
         case when k.is_archived then 'Archived' else k.title end, '/contacts/' || k.ref, 10::real,
         null::public.status_kind, null::text, true
  from public.contacts k
  where v_ref is not null and k.ref = v_ref and (p_types is null or 'contact' = any (p_types))
  union all
  select 'department', dp.id, dp.ref, dp.name,
         case when dp.is_archived then 'Archived' else initcap(replace(dp.kind::text, '_', ' ')) end,
         '/departments/' || dp.ref, 10::real, null::public.status_kind, null::text, true
  from public.departments dp
  where v_ref is not null and dp.ref = v_ref and (p_types is null or 'department' = any (p_types))

  -- Members: active only --------------------------------------------------------------
  union all
  select 'member', x.id, null::text, x.display_name,
         coalesce((select string_agg(pd.label, ', ' order by pd.assigned_at)
                   from public.member_position_details pd
                   where pd.member_id = x.id and pd.is_current), 'No current position'),
         '/members/' || x.id, x.score, null::public.status_kind, null::text, false
  from (
    select m.id, m.display_name,
           greatest(private.name_rank(v_q, v_esc, m.display_name),
                    private.name_rank(v_q, v_esc, coalesce(m.full_name, '')))::real as score
    from public.members m
    where m.status = 'active'
      and (p_types is null or 'member' = any (p_types))
      and (m.display_name ilike '%' || v_esc || '%' escape '\'
        or m.full_name ilike '%' || v_esc || '%' escape '\'
        or v_q operator(extensions.<%) m.display_name)
    order by score desc, m.display_name
    limit v_limit
  ) x

  -- Committees -------------------------------------------------------------------------
  union all
  select 'committee', x.id, null::text, x.name,
         case x.kind when 'executive' then 'Executive affiliation' else 'Standing committee' end,
         '/committees/' || x.id, x.score, null::public.status_kind, null::text, false
  from (
    select co.id, co.name, co.kind, private.name_rank(v_q, v_esc, co.name) as score
    from public.committees co
    where not co.is_archived
      and (p_types is null or 'committee' = any (p_types))
      and (co.name ilike '%' || v_esc || '%' escape '\' or v_q operator(extensions.<%) co.name)
    order by score desc, co.name
    limit v_limit
  ) x

  -- Initiatives ------------------------------------------------------------------------
  union all
  select 'initiative', x.id, x.ref, x.title,
         cat.label || ' · target ' || to_char(x.target_date, 'Mon FMDD, YYYY'),
         '/initiatives/' || x.ref, x.score, st.kind, st.label, false
  from (
    select i.id, i.ref, i.title, i.target_date, i.category_id, i.status_id,
           greatest(private.name_rank(v_q, v_esc, i.title),
                    0.6 * ts_rank_cd(i.search_vector, v_tsq, 32))::real as score
    from public.initiatives i
    where (p_types is null or 'initiative' = any (p_types))
      and i.ref is distinct from v_ref
      and (i.title ilike '%' || v_esc || '%' escape '\'
        or (v_q operator(extensions.<%) i.title and extensions.word_similarity(v_q, i.title) >= 0.6)
        or i.search_vector @@ v_tsq)
    order by score desc, i.last_update_at desc
    limit v_limit
  ) x
  join public.categories cat on cat.id = x.category_id
  join public.initiative_statuses st on st.id = x.status_id

  -- Communications ---------------------------------------------------------------------
  union all
  select 'communication', x.id, x.ref, x.subject,
         to_char(private.local_date(x.occurred_at), 'Mon FMDD, YYYY') || ' · ' || k.full_name,
         '/communications/' || x.ref, x.score, null::public.status_kind, null::text, false
  from (
    select c.id, c.ref, c.subject, c.occurred_at, c.contact_id,
           greatest(private.name_rank(v_q, v_esc, c.subject),
                    0.6 * ts_rank_cd(c.search_vector, v_tsq, 32))::real as score
    from public.communications c
    where (p_types is null or 'communication' = any (p_types))
      and c.ref is distinct from v_ref
      and (c.subject ilike '%' || v_esc || '%' escape '\'
        or (v_q operator(extensions.<%) c.subject and extensions.word_similarity(v_q, c.subject) >= 0.6)
        or c.search_vector @@ v_tsq)
    order by score desc, c.occurred_at desc
    limit v_limit
  ) x
  join public.contacts k on k.id = x.contact_id

  -- Departments (not archived) ---------------------------------------------------------
  union all
  select 'department', x.id, x.ref, x.name,
         initcap(replace(x.kind::text, '_', ' ')), '/departments/' || x.ref, x.score,
         null::public.status_kind, null::text, false
  from (
    select dp.id, dp.ref, dp.name, dp.kind,
           greatest(private.name_rank(v_q, v_esc, dp.name),
                    0.6 * ts_rank_cd(dp.search_vector, v_tsq, 32))::real as score
    from public.departments dp
    where not dp.is_archived
      and (p_types is null or 'department' = any (p_types))
      and dp.ref is distinct from v_ref
      and (dp.name ilike '%' || v_esc || '%' escape '\'
        or v_q operator(extensions.<%) dp.name
        or dp.search_vector @@ v_tsq)
    order by score desc, dp.name
    limit v_limit
  ) x

  -- Contacts (not archived) ------------------------------------------------------------
  union all
  select 'contact', x.id, x.ref, x.full_name,
         concat_ws(' · ', nullif(x.title, ''), dp.name), '/contacts/' || x.ref, x.score,
         null::public.status_kind, null::text, false
  from (
    select k.id, k.ref, k.full_name, k.title, k.department_id,
           greatest(private.name_rank(v_q, v_esc, k.full_name),
                    0.6 * ts_rank_cd(k.search_vector, v_tsq, 32))::real as score
    from public.contacts k
    where not k.is_archived
      and (p_types is null or 'contact' = any (p_types))
      and k.ref is distinct from v_ref
      and (k.full_name ilike '%' || v_esc || '%' escape '\'
        or v_q operator(extensions.<%) k.full_name
        or k.search_vector @@ v_tsq)
    order by score desc, k.full_name
    limit v_limit
  ) x
  left join public.departments dp on dp.id = x.department_id

  -- Decisions --------------------------------------------------------------------------
  union all
  select 'decision', x.id, x.ref, x.title,
         to_char(x.decided_on, 'Mon FMDD, YYYY') || ' · ' || x.decided_by, '/decisions/' || x.ref, x.score,
         null::public.status_kind, null::text, false
  from (
    select d.id, d.ref, d.title, d.decided_on, d.decided_by,
           greatest(private.name_rank(v_q, v_esc, d.title),
                    0.6 * ts_rank_cd(d.search_vector, v_tsq, 32))::real as score
    from public.decisions d
    where (p_types is null or 'decision' = any (p_types))
      and d.ref is distinct from v_ref
      and (d.title ilike '%' || v_esc || '%' escape '\'
        or (v_q operator(extensions.<%) d.title and extensions.word_similarity(v_q, d.title) >= 0.6)
        or d.search_vector @@ v_tsq)
    order by score desc, d.decided_on desc
    limit v_limit
  ) x

  -- Documents: not archived, and only through a record they are attached to --------------
  union all
  select 'document', x.id, null::text, x.title,
         case x.kind when 'link' then 'Link' else 'File' end || ' on ' || a.ref, a.url, x.score,
         null::public.status_kind, null::text, false
  from (
    select doc.id, doc.title, doc.kind,
           greatest(private.name_rank(v_q, v_esc, doc.title),
                    0.6 * ts_rank_cd(doc.search_vector, v_tsq, 32))::real as score
    from public.documents doc
    where not doc.is_archived
      and (p_types is null or 'document' = any (p_types))
      and (doc.title ilike '%' || v_esc || '%' escape '\'
        or (v_q operator(extensions.<%) doc.title and extensions.word_similarity(v_q, doc.title) >= 0.6)
        or doc.search_vector @@ v_tsq)
    order by score desc, doc.created_at desc
    limit v_limit
  ) x
  cross join lateral (
    -- The first record the document is attached to that has a page, as the caller sees it.
    select r.ref, r.url
    from public.record_links_both l
    cross join lateral (
      select coalesce(
        (select i.ref from public.initiatives i where l.linked_type = 'initiative' and i.id = l.linked_id),
        (select c.ref from public.communications c where l.linked_type = 'communication' and c.id = l.linked_id),
        (select d.ref from public.decisions d where l.linked_type = 'decision' and d.id = l.linked_id),
        (select k.ref from public.contacts k where l.linked_type = 'contact' and k.id = l.linked_id),
        (select dp.ref from public.departments dp where l.linked_type = 'department' and dp.id = l.linked_id)
      ) as ref
    ) lr
    cross join lateral (
      select lr.ref as ref,
             case l.linked_type
               when 'initiative' then '/initiatives/' when 'communication' then '/communications/'
               when 'decision' then '/decisions/' when 'contact' then '/contacts/'
               when 'department' then '/departments/'
             end || lr.ref as url
    ) r
    where l.record_type = 'document' and l.record_id = x.id and l.linked_type <> 'document'
      and lr.ref is not null
    order by l.created_at
    limit 1
  ) a

  order by 7 desc, 4;
end
$$;

revoke execute on function public.search(text, text[], int) from public, anon;
grant execute on function public.search(text, text[], int) to authenticated;
