-- =====================================================================================
-- Task 12.1: meeting minutes and the action items suggested from them.
--
-- Minutes belong to a committee and a meeting date. The text comes from a file in the
-- documents bucket (a PDF or Word file, saved as a `documents` row) or from pasted text.
-- Extraction (src/server/minutes/) proposes tasks and initiatives, which are stored as
-- `minutes_suggestions` for a person to accept, edit or reject one by one (task 12.2);
-- nothing is created from a suggestion until then.
--
-- Access: the member who uploaded the minutes, anyone affiliated with the minutes'
-- committee (a position or the roster, member_affiliations) and Leadership read them.
-- Logging a record is needed to upload or to decide a suggestion. The minutes' document
-- follows the same rule instead of "attached to a record": a minutes file is readable by
-- exactly the people who read its minutes, and linking it to an initiative never makes it
-- readable by everyone.
--
-- Usage of the AI service goes in the existing autofill_calls table, now with a `feature`
-- column, so autofill and minutes share one monthly count (public.autofill_gate()).
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- 1. Types and the shared usage table
-- -------------------------------------------------------------------------------------

create type public.minutes_status as enum ('needs_review', 'reviewed');
create type public.minutes_suggestion_kind as enum ('task', 'initiative');
create type public.minutes_suggestion_status as enum ('pending', 'accepted', 'rejected');

alter table public.autofill_calls
  add column feature text not null default 'autofill' check (feature in ('autofill', 'minutes'));
grant insert (feature) on public.autofill_calls to authenticated;


-- -------------------------------------------------------------------------------------
-- 2. Tables
-- -------------------------------------------------------------------------------------

create table public.meeting_minutes (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references public.committees (id),
  meeting_date date not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  -- The uploaded file, or the pasted text: exactly one.
  document_id uuid unique references public.documents (id),
  pasted_text text check (pasted_text is null or length(btrim(pasted_text)) between 1 and 200000),
  status public.minutes_status not null default 'needs_review',
  -- The model that read them, for the record (MINUTES_MODEL can change over time).
  model text not null,
  uploaded_by uuid references public.members (id) default private.current_member_id(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint meeting_minutes_one_source check ((document_id is null) <> (pasted_text is null))
);
create index meeting_minutes_committee on public.meeting_minutes (committee_id, meeting_date desc);
create index meeting_minutes_uploaded_by on public.meeting_minutes (uploaded_by) where uploaded_by is not null;

create table public.minutes_suggestions (
  id uuid primary key default gen_random_uuid(),
  minutes_id uuid not null references public.meeting_minutes (id) on delete cascade,
  kind public.minutes_suggestion_kind not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null default '' check (length(description) <= 5000),
  -- A directory member the name in the minutes matched, or the name as written.
  proposed_owner_member_id uuid references public.members (id),
  proposed_owner_text text check (proposed_owner_text is null or length(btrim(proposed_owner_text)) between 1 and 200),
  proposed_due_date date,
  committee_id uuid references public.committees (id),
  -- The passage of the minutes the item came from, so a reviewer can check it.
  source_excerpt text not null default '' check (length(source_excerpt) <= 1000),
  status public.minutes_suggestion_status not null default 'pending',
  sort_order integer not null default 0,
  -- Set by task 12.2 when accepted: the record that was created.
  created_task_id uuid references public.tasks (id) on delete set null,
  created_initiative_id uuid references public.initiatives (id) on delete set null,
  decided_by uuid references public.members (id),                   -- system
  decided_at timestamptz,                                            -- system
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint minutes_suggestions_decided check ((status = 'pending') = (decided_at is null)),
  constraint minutes_suggestions_created_task check (
    created_task_id is null or (kind = 'task' and status = 'accepted')),
  constraint minutes_suggestions_created_initiative check (
    created_initiative_id is null or (kind = 'initiative' and status = 'accepted'))
);
create index minutes_suggestions_minutes on public.minutes_suggestions (minutes_id, sort_order);
create index minutes_suggestions_pending on public.minutes_suggestions (minutes_id) where status = 'pending';
create index minutes_suggestions_task on public.minutes_suggestions (created_task_id) where created_task_id is not null;
create index minutes_suggestions_initiative on public.minutes_suggestions (created_initiative_id)
  where created_initiative_id is not null;

create trigger meeting_minutes_stamp before update on public.meeting_minutes
  for each row execute function private.stamp_updated();
create trigger minutes_suggestions_stamp before update on public.minutes_suggestions
  for each row execute function private.stamp_updated();


-- -------------------------------------------------------------------------------------
-- 3. Triggers
-- -------------------------------------------------------------------------------------

-- Deciding a suggestion stamps who and when, whatever the client sends (no grants on the
-- columns); a decided suggestion can't be reopened (the update policy also refuses it).
create function private.minutes_suggestion_decide()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status <> 'pending' then
    new.decided_by := private.current_member_id();
    new.decided_at := now();
  elsif new.status is distinct from old.status then
    raise exception 'A decided suggestion cannot be changed back' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger minutes_suggestions_decide before update on public.minutes_suggestions
  for each row execute function private.minutes_suggestion_decide();

-- When the last pending suggestion is decided the minutes are reviewed. Security definer
-- because the person deciding may not hold the right to edit the minutes row itself.
create function private.minutes_sync_status()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status <> 'pending'
     and not exists (select 1 from public.minutes_suggestions s where s.minutes_id = new.minutes_id and s.status = 'pending') then
    update public.meeting_minutes set status = 'reviewed' where id = new.minutes_id and status <> 'reviewed';
  end if;
  return null;
end
$$;
create trigger minutes_suggestions_sync_status after update of status on public.minutes_suggestions
  for each row execute function private.minutes_sync_status();


-- -------------------------------------------------------------------------------------
-- 4. Access
-- -------------------------------------------------------------------------------------

-- Read minutes: the uploader, anyone affiliated with the committee, Leadership.
create function private.can_read_minutes(p_minutes_id uuid)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
begin
  if v_member is null or p_minutes_id is null then
    return false;
  end if;
  if private.has_capability('edit_any_record') then
    return true;
  end if;
  return exists (
    select 1 from public.meeting_minutes m
    where m.id = p_minutes_id
      and (m.uploaded_by = v_member or m.committee_id = any (private.my_committee_ids()))
  );
end
$$;

-- A document that is the file of some minutes, and whether the caller reads those minutes.
create function private.document_is_minutes(p_document_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.meeting_minutes m where m.document_id = p_document_id)
$$;

create function private.can_read_minutes_document(p_document_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.meeting_minutes m
    where m.document_id = p_document_id and private.can_read_minutes(m.id)
  )
$$;

-- Documents: a minutes file is read by whoever reads its minutes, and by nobody through
-- "attached to a record". Everything else is unchanged from task 11.1.
create or replace function private.can_read_document(p_document_id uuid)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
begin
  if v_member is null or p_document_id is null then
    return false;
  end if;
  if exists (select 1 from public.documents d where d.id = p_document_id and d.uploaded_by = v_member) then
    return true;
  end if;
  if private.has_capability('edit_any_record') then
    return true;
  end if;
  if private.document_is_minutes(p_document_id) then
    return private.can_read_minutes_document(p_document_id);
  end if;
  if private.has_capability('view_records') and private.document_is_attached_to_shared_record(p_document_id) then
    return true;
  end if;
  return private.has_capability('finance_access') and private.document_is_attached_to_finance(p_document_id);
end
$$;

alter policy documents_select_reader on public.documents
  using (
    uploaded_by = (select private.current_member_id())
    or (select private.has_capability('edit_any_record'))
    or (private.document_is_minutes(id) and private.can_read_minutes_document(id))
    or (not private.document_is_minutes(id) and (
      ((select private.has_capability('view_records')) and private.document_is_attached_to_shared_record(id))
      or ((select private.has_capability('finance_access')) and private.document_is_attached_to_finance(id))
    ))
  );

alter table public.meeting_minutes enable row level security;
alter table public.minutes_suggestions enable row level security;

create policy meeting_minutes_select_reader on public.meeting_minutes for select to authenticated
  using (
    uploaded_by = (select private.current_member_id())
    or committee_id in (select unnest(private.my_committee_ids()))
    or (select private.has_capability('edit_any_record'))
  );
-- The file, if any, must be one the caller uploaded: nobody can hand minutes someone
-- else's document and so widen who reads it.
create policy meeting_minutes_insert_logger on public.meeting_minutes for insert to authenticated
  with check (
    (select private.has_capability('log_records'))
    and uploaded_by = (select private.current_member_id())
    and (document_id is null or exists (
      select 1 from public.documents d
      where d.id = document_id and d.uploaded_by = (select private.current_member_id())))
  );
create policy meeting_minutes_update_uploader on public.meeting_minutes for update to authenticated
  using (
    (uploaded_by = (select private.current_member_id()) and (select private.has_capability('log_records')))
    or (select private.has_capability('edit_any_record'))
  )
  with check (
    (uploaded_by = (select private.current_member_id()) and (select private.has_capability('log_records')))
    or (select private.has_capability('edit_any_record'))
  );

create policy minutes_suggestions_select_reader on public.minutes_suggestions for select to authenticated
  using (private.can_read_minutes(minutes_id));
create policy minutes_suggestions_insert_uploader on public.minutes_suggestions for insert to authenticated
  with check (
    (select private.has_capability('log_records'))
    and exists (
      select 1 from public.meeting_minutes m
      where m.id = minutes_id and m.uploaded_by = (select private.current_member_id()))
  );
-- Whoever reads the minutes and may log records decides the suggestions; a decision is final.
create policy minutes_suggestions_update_reader on public.minutes_suggestions for update to authenticated
  using (
    status = 'pending'
    and (select private.has_capability('log_records'))
    and private.can_read_minutes(minutes_id)
  )
  with check (
    (select private.has_capability('log_records'))
    and private.can_read_minutes(minutes_id)
  );
-- No delete policies: minutes are kept (a suggestion is rejected, not deleted).

grant select on public.meeting_minutes, public.minutes_suggestions to authenticated;
grant insert (committee_id, meeting_date, title, document_id, pasted_text, status, model)
  on public.meeting_minutes to authenticated;
grant update (title, meeting_date) on public.meeting_minutes to authenticated;
grant insert (minutes_id, kind, title, description, proposed_owner_member_id, proposed_owner_text,
              proposed_due_date, committee_id, source_excerpt, sort_order)
  on public.minutes_suggestions to authenticated;
grant update (title, description, proposed_owner_member_id, proposed_owner_text, proposed_due_date,
              committee_id, status, created_task_id, created_initiative_id)
  on public.minutes_suggestions to authenticated;


-- -------------------------------------------------------------------------------------
-- 5. Saving a processed document in one transaction
-- -------------------------------------------------------------------------------------

-- p_document: null for pasted text, else {id, title, storage_path, mime_type, size_bytes}
-- (the file is already in Storage). p_suggestions: an array of objects with kind, title,
-- description, proposed_owner_member_id, proposed_owner_text, proposed_due_date,
-- committee_id and source_excerpt. Security invoker: every row passes the policies above,
-- and any failure rolls the document, the minutes and the suggestions back together.
create function public.create_minutes(
  p_committee_id uuid,
  p_meeting_date date,
  p_title text,
  p_model text,
  p_pasted_text text,
  p_document jsonb,
  p_suggestions jsonb
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_document uuid;
  v_minutes uuid;
  v_count integer := coalesce(jsonb_array_length(p_suggestions), 0);
begin
  if p_suggestions is not null and jsonb_typeof(p_suggestions) <> 'array' then
    raise exception 'Suggestions must be an array' using errcode = '22023';
  end if;
  if v_count > 100 then
    raise exception 'Too many suggestions' using errcode = '22023';
  end if;
  if (p_document is null) = (p_pasted_text is null) then
    raise exception 'Give either a file or pasted text' using errcode = '22023';
  end if;

  if p_document is not null then
    insert into public.documents (id, title, kind, storage_path, mime_type, size_bytes)
    values ((p_document ->> 'id')::uuid, p_document ->> 'title', 'file', p_document ->> 'storage_path',
            p_document ->> 'mime_type', (p_document ->> 'size_bytes')::bigint)
    returning id into v_document;
  end if;

  insert into public.meeting_minutes (committee_id, meeting_date, title, document_id, pasted_text, status, model)
  values (p_committee_id, p_meeting_date, p_title, v_document, p_pasted_text,
          case when v_count = 0 then 'reviewed' else 'needs_review' end::public.minutes_status, p_model)
  returning id into v_minutes;

  insert into public.minutes_suggestions (minutes_id, kind, title, description, proposed_owner_member_id,
                                          proposed_owner_text, proposed_due_date, committee_id,
                                          source_excerpt, sort_order)
  select v_minutes,
         (s.value ->> 'kind')::public.minutes_suggestion_kind,
         s.value ->> 'title',
         coalesce(s.value ->> 'description', ''),
         nullif(s.value ->> 'proposed_owner_member_id', '')::uuid,
         nullif(s.value ->> 'proposed_owner_text', ''),
         nullif(s.value ->> 'proposed_due_date', '')::date,
         nullif(s.value ->> 'committee_id', '')::uuid,
         coalesce(s.value ->> 'source_excerpt', ''),
         (s.ordinality - 1)::integer
  from jsonb_array_elements(coalesce(p_suggestions, '[]'::jsonb)) with ordinality s;

  return v_minutes;
end
$$;

revoke execute on function public.create_minutes(uuid, date, text, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.create_minutes(uuid, date, text, text, text, jsonb, jsonb) to authenticated;

-- Helpers are called from policies, never directly by clients.
revoke execute on function
  private.can_read_minutes(uuid),
  private.document_is_minutes(uuid),
  private.can_read_minutes_document(uuid)
from public, anon;
