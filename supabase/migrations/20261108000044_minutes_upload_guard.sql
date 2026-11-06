-- Task 12.R: processing minutes may only touch a fresh upload of the caller's own.
--
-- The minutes action reads a file from Storage, sends it to the AI service and removes it
-- again if saving fails. Those steps must only ever apply to an object the caller just
-- uploaded and that no documents row claims yet. This answers that in one place: true when
-- the object exists in the documents bucket, was uploaded by the caller, and its folder id
-- has no documents row (and no row elsewhere uses that path). Storage's list endpoint does
-- not return the owner, and storage.objects is not readable through the API, hence a
-- security definer function that only ever reports about the caller's own upload.
create function public.is_fresh_own_upload(p_document_id uuid, p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and private.current_member_id() is not null
    and not exists (select 1 from public.documents d where d.id = p_document_id)
    and not exists (select 1 from public.documents d where d.storage_path = p_document_id::text || '/' || p_name)
    and exists (
      select 1 from storage.objects o
      where o.bucket_id = 'documents'
        and o.name = p_document_id::text || '/' || p_name
        and o.owner_id = (select auth.uid())::text
    )
$$;

revoke execute on function public.is_fresh_own_upload(uuid, text) from public, anon;
grant execute on function public.is_fresh_own_upload(uuid, text) to authenticated;
