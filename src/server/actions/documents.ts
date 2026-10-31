"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import { toActionError } from "@/lib/db-errors";
import {
  DOCUMENT_BUCKET,
  formatBytes,
  resolveMimeType,
  safeFileName,
  storedFileProblem,
} from "@/lib/documents";
import {
  archiveDocumentSchema,
  attachFileSchema,
  attachLinkSchema,
  prepareUploadSchema,
} from "@/lib/schemas/documents";
import { createClient } from "@/lib/supabase/server";
import { getMaxUploadMb } from "@/server/queries/documents";

// Documents (ARCHITECTURE.md section 11). A file goes to Storage from the browser, under the
// user's session; these actions decide the id and path first and save the row afterwards.
// RLS and the storage policies are the authority on who may do any of it.

/**
 * Step 1: check the file against the type list and the Settings size limit, and hand back
 * the id and object path the browser uploads to.
 */
export async function prepareDocumentUpload(input: unknown): Promise<
  ActionResult<{
    documentId: string;
    path: string;
    mimeType: string;
  }>
> {
  const parsed = prepareUploadSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { fileName, mimeType, sizeBytes } = parsed.data;
  const resolved = resolveMimeType(fileName, mimeType);
  if (!resolved)
    return fail(
      "invalid",
      "That file type isn't supported. Upload a PDF, image, Word, Excel, PowerPoint, text or CSV file.",
    );
  const limitMb = await getMaxUploadMb();
  if (sizeBytes > limitMb * 1024 * 1024)
    return fail(
      "invalid",
      `That file is ${formatBytes(sizeBytes)}. Files can be up to ${limitMb} MB.`,
    );
  const documentId = crypto.randomUUID();
  return ok({
    documentId,
    path: `${documentId}/${safeFileName(fileName)}`,
    mimeType: resolved,
  });
}

async function attach(
  documentId: string,
  to: { type: string; id: string },
): Promise<ActionResult<{ id: string }>> {
  const supabase = await createClient();
  const { error } = await supabase.from("record_links").insert({
    a_type: "document",
    a_id: documentId,
    b_type: to.type as "initiative",
    b_id: to.id,
  });
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok({ id: documentId });
}

/**
 * Step 2: the file is in Storage. Read its real size and type from Storage (not from the
 * browser), save the document and attach it to the record.
 */
export async function attachUploadedFile(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = attachFileSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { documentId, fileName, title, to } = parsed.data;
  const supabase = await createClient();
  const bucket = supabase.storage.from(DOCUMENT_BUCKET);
  const name = safeFileName(fileName);
  const { data: listed } = await bucket.list(documentId, { limit: 10 });
  const object = listed?.find((o) => o.name === name);
  if (!object) return fail("not_found", "The upload didn't finish. Try again.");
  const sizeBytes = Number(object.metadata?.size ?? 0);
  const mimeType = String(object.metadata?.mimetype ?? "") || null;

  // The browser's numbers were only a first check: hold the stored object to the Settings
  // limit and the type list, and drop the unattached object if it breaks either.
  const problem = storedFileProblem(
    sizeBytes,
    mimeType,
    await getMaxUploadMb(),
  );
  if (problem) {
    await bucket.remove([`${documentId}/${name}`]);
    return fail("invalid", problem);
  }

  const { error } = await supabase.from("documents").insert({
    id: documentId,
    title,
    kind: "file",
    storage_path: `${documentId}/${name}`,
    mime_type: mimeType,
    size_bytes: sizeBytes,
  });
  if (error) {
    await bucket.remove([`${documentId}/${name}`]);
    return { ok: false, error: toActionError(error) };
  }
  const linked = await attach(documentId, to);
  if (!linked.ok) {
    // Not attached to anything: archive the row and drop the file rather than leave it behind.
    await supabase
      .from("documents")
      .update({ is_archived: true })
      .eq("id", documentId);
    await bucket.remove([`${documentId}/${name}`]);
  }
  return linked;
}

/** Called when the browser upload fails midway or the person cancels: removes a stray object. */
export async function discardUpload(
  input: unknown,
): Promise<ActionResult<{ ok: true }>> {
  const path =
    typeof input === "string" && /^[0-9a-f-]{36}\/[A-Za-z0-9._-]+$/i.test(input)
      ? input
      : null;
  if (!path) return fail("invalid", "That isn't an upload.");
  const supabase = await createClient();
  await supabase.storage.from(DOCUMENT_BUCKET).remove([path]);
  return ok({ ok: true });
}

export async function attachLink(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = attachLinkSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { title, url, to } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("documents")
    .insert({ title, kind: "link", url })
    .select("id")
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  const linked = await attach(data.id, to);
  if (!linked.ok)
    await supabase
      .from("documents")
      .update({ is_archived: true })
      .eq("id", data.id);
  return linked;
}

/** Documents are archived, never deleted (D7). Restoring brings it back to its records. */
export async function setDocumentArchived(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = archiveDocumentSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("documents")
    .update({ is_archived: parsed.data.archived })
    .eq("id", parsed.data.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You don't have permission to do that.");
  revalidatePath("/", "layout");
  return ok({ id: data.id });
}
