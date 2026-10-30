-- =====================================================================================
-- Task 1.3: Storage policies (ARCHITECTURE.md sections 5.6 and 11).
--
-- Policies on storage.objects are permissive and OR together, so every policy names its
-- bucket. A bucket without policies (any future one) is closed.
-- =====================================================================================

-- documents (private): a file follows the document it belongs to. Object names are
-- '<document id>/<file name>'; the helpers in migration 6 resolve the id safely.
create policy objects_documents_select_reader on storage.objects for select to authenticated
  using (bucket_id = 'documents' and private.can_read_document_object(name, owner_id));
create policy objects_documents_insert_logger on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and private.can_upload_document_object(name));
create policy objects_documents_update_uploader on storage.objects for update to authenticated
  using (bucket_id = 'documents' and private.can_manage_document_object(name, owner_id))
  with check (bucket_id = 'documents' and private.can_manage_document_object(name, owner_id));
create policy objects_documents_delete_uploader on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and private.can_manage_document_object(name, owner_id));

-- branding (public, D8): the logo shows on the sign-in page and in emails, so anyone may
-- read it; only Leadership changes it (Settings > Branding).
create policy objects_branding_select_public on storage.objects for select to anon, authenticated
  using (bucket_id = 'branding');
create policy objects_branding_insert_admin on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and (select private.has_capability('administer')));
create policy objects_branding_update_admin on storage.objects for update to authenticated
  using (bucket_id = 'branding' and (select private.has_capability('administer')))
  with check (bucket_id = 'branding' and (select private.has_capability('administer')));
create policy objects_branding_delete_admin on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and (select private.has_capability('administer')));
