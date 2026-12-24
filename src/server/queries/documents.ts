import "server-only";
import { DOCUMENT_BUCKET, previewKind } from "@/lib/documents";
import type { RecordType } from "@/lib/record-types";
import { createClient } from "@/lib/supabase/server";

// Reads for documents (task 3.10), under the caller's session. A file is shown through a
// short-lived signed URL; the storage policy decides whether the caller can get one.

export type DocumentItem = {
  id: string;
  /** The record_links row that attaches it to the record being viewed. */
  linkId: string;
  title: string;
  kind: "file" | "link";
  url: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  createdAt: string;
  uploadedById: string | null;
  uploadedByName: string | null;
  /** A signed URL for a file: inline for what the browser previews, a download otherwise. */
  fileUrl: string | null;
  preview: "pdf" | "image" | null;
};

const SIGNED_URL_SECONDS = 10 * 60;

/** The administrator-set upload limit in MB (Settings), falling back to the default. */
export async function getMaxUploadMb(): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("settings")
    .select("max_upload_mb")
    .maybeSingle()
    .throwOnError();
  return data?.max_upload_mb ?? 25;
}

/** Documents attached to a record, newest first. Archived ones are left out. */
export async function listDocumentsFor(
  type: RecordType | "finance_request",
  id: string,
): Promise<DocumentItem[]> {
  const supabase = await createClient();
  const { data: links } = await supabase
    .from("record_links_both")
    .select("link_id, linked_id, created_at")
    .eq("record_type", type)
    .eq("record_id", id)
    .eq("linked_type", "document")
    .throwOnError();
  const linkOf = new Map((links ?? []).map((l) => [l.linked_id!, l.link_id!]));
  if (linkOf.size === 0) return [];

  const { data: docs } = await supabase
    .from("documents")
    .select(
      "id, title, kind, url, storage_path, mime_type, size_bytes, created_at, uploaded_by, uploader:members!documents_uploaded_by_fkey(full_name)",
    )
    .in("id", [...linkOf.keys()])
    .eq("is_archived", false)
    .order("created_at", { ascending: false })
    .throwOnError();

  const rows = docs ?? [];
  const inline = rows.filter(
    (d) => d.storage_path && previewKind(d.mime_type) !== null,
  );
  const download = rows.filter(
    (d) => d.storage_path && previewKind(d.mime_type) === null,
  );
  const urlByPath = new Map<string, string>();
  const bucket = supabase.storage.from(DOCUMENT_BUCKET);
  const [a, b] = await Promise.all([
    inline.length
      ? bucket.createSignedUrls(
          inline.map((d) => d.storage_path!),
          SIGNED_URL_SECONDS,
        )
      : null,
    download.length
      ? bucket.createSignedUrls(
          download.map((d) => d.storage_path!),
          SIGNED_URL_SECONDS,
          { download: true },
        )
      : null,
  ]);
  for (const entry of [...(a?.data ?? []), ...(b?.data ?? [])])
    if (entry.path && entry.signedUrl)
      urlByPath.set(entry.path, entry.signedUrl);

  return rows.map((d) => ({
    id: d.id,
    linkId: linkOf.get(d.id)!,
    title: d.title,
    kind: d.kind,
    url: d.url,
    mimeType: d.mime_type,
    sizeBytes: d.size_bytes,
    createdAt: d.created_at,
    uploadedById: d.uploaded_by,
    uploadedByName: d.uploader?.full_name ?? null,
    fileUrl: d.storage_path ? (urlByPath.get(d.storage_path) ?? null) : null,
    preview: previewKind(d.mime_type),
  }));
}
