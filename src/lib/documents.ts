// What a document upload may be (ARCHITECTURE.md section 11). Client-safe: no server imports.
// The `documents` bucket enforces the same MIME allow-list and a 50 MB cap as the hard limits;
// `settings.max_upload_mb` is the lower, administrator-set limit the app checks first.

export const DOCUMENT_BUCKET = "documents";

/** Extension -> MIME type, for browsers that report no type (common for Office files). */
const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  txt: "text/plain",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export const ALLOWED_MIME_TYPES: readonly string[] = [
  ...new Set(Object.values(MIME_BY_EXTENSION)),
];

/** Shown beside the file chooser. */
export const ACCEPTED_FILE_LABEL =
  "PDF, images, Word, Excel, PowerPoint, text or CSV";
export const FILE_INPUT_ACCEPT = Object.keys(MIME_BY_EXTENSION)
  .map((e) => `.${e}`)
  .join(",");

/** The MIME type to store: the browser's when it is an allowed one, else from the extension. */
export function resolveMimeType(
  fileName: string,
  reported: string,
): string | null {
  const type = reported.toLowerCase();
  if (ALLOWED_MIME_TYPES.includes(type)) return type;
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[extension] ?? null;
}

/**
 * Re-checks what Storage actually holds against the Settings limit and the allow-list (the
 * browser-reported values are only a first check). Returns a message on violation, else null.
 */
export function storedFileProblem(
  sizeBytes: number,
  mimeType: string | null,
  limitMb: number,
): string | null {
  if (sizeBytes > limitMb * 1024 * 1024)
    return `That file is ${formatBytes(sizeBytes)}. Files can be up to ${limitMb} MB.`;
  const type = mimeType?.split(";")[0]?.trim().toLowerCase();
  if (type && !ALLOWED_MIME_TYPES.includes(type))
    return "That file type isn't supported. Upload a PDF, image, Word, Excel, PowerPoint, text or CSV file.";
  return null;
}

/** A storage-safe file name: letters, digits, dot, dash, underscore; never empty. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name;
  const cleaned = base
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(-120);
  return cleaned || "file";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export type PreviewKind = "pdf" | "image" | null;

/** Which files the browser can show inline. HEIC is not displayed by most browsers. */
export function previewKind(mimeType: string | null): PreviewKind {
  if (mimeType === "application/pdf") return "pdf";
  if (mimeType && /^image\/(png|jpeg|gif|webp)$/.test(mimeType)) return "image";
  return null;
}
