"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import {
  ACCEPTED_FILE_LABEL,
  DOCUMENT_BUCKET,
  FILE_INPUT_ACCEPT,
  formatBytes,
  resolveMimeType,
  safeFileName,
} from "@/lib/documents";
import { RecordPicker } from "@/components/links/record-picker";
import { RecordRef } from "@/components/ui/record-ref";
import {
  RECORD_TYPE_LABELS,
  RECORD_TYPES,
  type RecordType,
} from "@/lib/record-types";
import type { LinkCandidate } from "@/server/queries/links";
import {
  attachLink,
  attachUploadedFile,
  discardUpload,
  prepareDocumentUpload,
} from "@/server/actions/documents";

/** Every record type but documents themselves can hold a document. */
const ATTACHABLE = RECORD_TYPES.filter((t) => t !== "document");
const NONE_EXCLUDED: ReadonlySet<string> = new Set();

const titleFromName = (name: string) =>
  name
    .replace(/\.[A-Za-z0-9]{1,5}$/, "")
    .replace(/[_]+/g, " ")
    .trim();

type Target = { type: RecordType | "finance_request"; id: string };

/**
 * The four writes behind attaching a document. The defaults serve every ordinary record;
 * finance requests pass their own, which check `finance_access` first (task 11.3).
 */
export type DocumentApi = {
  prepare: typeof prepareDocumentUpload;
  attachFile: (input: {
    documentId: string;
    fileName: string;
    title: string;
  }) => ReturnType<typeof attachUploadedFile>;
  attachLink: (input: {
    title: string;
    url: string;
  }) => ReturnType<typeof attachLink>;
  discard: typeof discardUpload;
};

/**
 * "Attach a document": upload a file (straight to Storage under the user's session) or
 * paste a link. Either way the document is attached to `self` and shows on its page.
 */
export function AttachDocument({
  self,
  maxUploadMb,
  api,
}: {
  self: Target;
  maxUploadMb: number;
  api?: DocumentApi;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Attach document
      </Button>
      <AttachDocumentSheet
        open={open}
        onOpenChange={setOpen}
        self={self}
        maxUploadMb={maxUploadMb}
        api={api}
      />
    </>
  );
}

/**
 * The sheet on its own, for a record page and the +New menu. With no `self` (opened over a
 * list), it first asks which record the document belongs to.
 */
export function AttachDocumentSheet({
  open,
  onOpenChange,
  self,
  maxUploadMb,
  api,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  self: (Target & { ref?: string | null; title?: string }) | null;
  maxUploadMb: number;
  api?: DocumentApi;
}) {
  const toast = useToast();
  const setOpen = onOpenChange;
  const [picked, setPicked] = useState<LinkCandidate | null>(null);
  const target: Target | null = self ?? picked;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileTitle, setFileTitle] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [url, setUrl] = useState("");
  const [tab, setTab] = useState("file");
  const fileInput = useRef<HTMLInputElement>(null);

  function reset() {
    setFile(null);
    setFileTitle("");
    setLinkTitle("");
    setUrl("");
    setError(null);
    setTab("file");
    setPicked(null);
  }

  function problemWith(next: File): string | null {
    if (next.size > maxUploadMb * 1024 * 1024)
      return `That file is ${formatBytes(next.size)}. Files can be up to ${maxUploadMb} MB.`;
    if (!resolveMimeType(next.name, next.type))
      return `That file type isn't supported. Use ${ACCEPTED_FILE_LABEL}.`;
    return null;
  }

  function choose(next: File | null) {
    setFile(next);
    setError(next ? problemWith(next) : null);
    if (next) setFileTitle((t) => t || titleFromName(next.name));
  }

  function done(message: string) {
    setOpen(false);
    reset();
    toast.show({ title: message });
  }

  async function submitFile() {
    if (!target) return setError("Choose the record to attach it to.");
    if (!file) return setError("Choose a file to upload.");
    const problem = problemWith(file);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const prepared = await (api?.prepare ?? prepareDocumentUpload)({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      });
      if (!prepared.ok) return setError(prepared.error.message);
      const { documentId, path, mimeType } = prepared.data;
      const { createClient } = await import("@/lib/supabase/browser");
      const { error: uploadError } = await createClient()
        .storage.from(DOCUMENT_BUCKET)
        .upload(path, file, { contentType: mimeType, upsert: false });
      if (uploadError)
        return setError(`The upload failed: ${uploadError.message}`);
      const saved = await (api
        ? api.attachFile({
            documentId,
            fileName: safeFileName(file.name),
            title: fileTitle,
          })
        : attachUploadedFile({
            documentId,
            fileName: safeFileName(file.name),
            title: fileTitle,
            to: target as { type: RecordType; id: string },
          }));
      if (!saved.ok) {
        await (api?.discard ?? discardUpload)(path);
        return setError(saved.error.message);
      }
      done("Document attached");
    } catch {
      setError("The upload failed. Reload the page and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submitLink() {
    if (!target) return setError("Choose the record to attach it to.");
    setBusy(true);
    setError(null);
    try {
      const saved = await (api
        ? api.attachLink({ title: linkTitle, url })
        : attachLink({
            title: linkTitle,
            url,
            to: target as { type: RecordType; id: string },
          }));
      if (!saved.ok) return setError(saved.error.message);
      done("Link attached");
    } finally {
      setBusy(false);
    }
  }

  const uploading = tab === "file";
  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (busy) return;
          setOpen(next);
          if (!next) reset();
        }}
        title="Attach a document"
        description={
          self
            ? "It is added to this record and readable by everyone who can see it."
            : "Choose the record it belongs to, then add the file or link."
        }
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                reset();
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={uploading ? submitFile : submitLink}
            >
              {busy
                ? "Saving..."
                : uploading
                  ? "Upload and attach"
                  : "Attach link"}
            </Button>
          </>
        }
      >
        {self?.ref && (
          <p className="mb-4 flex min-w-0 items-center gap-2 text-table text-ink-muted">
            <span className="shrink-0">Attaching to</span>
            <RecordRef id={self.ref} />
            <span className="truncate text-ink">{self.title}</span>
          </p>
        )}
        {!self && (
          <div className="mb-5 flex flex-col gap-2">
            <span className="text-table font-semibold text-ink">
              Attach to{" "}
              <span className="font-normal text-ink-muted">(required)</span>
            </span>
            {picked ? (
              <div className="flex min-w-0 items-center gap-2 rounded-control border border-line bg-surface-sunken py-1 pr-1 pl-2.5 text-table">
                {picked.ref ? (
                  <RecordRef id={picked.ref} />
                ) : (
                  <span className="text-caption text-ink-muted">
                    {RECORD_TYPE_LABELS[picked.type]}
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate text-ink">
                  {picked.title}
                </span>
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => setPicked(null)}
                >
                  Change
                </Button>
              </div>
            ) : (
              <RecordPicker
                excluded={NONE_EXCLUDED}
                allowedTypes={ATTACHABLE}
                pickLabel="Choose"
                onPick={(record) => {
                  setPicked(record);
                  setError(null);
                }}
              />
            )}
          </div>
        )}
        <Tabs
          label="How to add the document"
          value={tab}
          onValueChange={(v) => {
            setTab(v);
            setError(null);
          }}
          items={[
            {
              value: "file",
              label: "Upload a file",
              content: (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="document-file"
                      className="text-table font-semibold text-ink"
                    >
                      File
                    </label>
                    <input
                      id="document-file"
                      ref={fileInput}
                      type="file"
                      accept={FILE_INPUT_ACCEPT}
                      onChange={(e) => choose(e.target.files?.[0] ?? null)}
                      className="text-table text-ink file:mr-3 file:h-9 file:rounded-control file:border file:border-line-strong file:bg-surface file:px-3.5 file:text-table file:font-semibold"
                    />
                    <p className="text-caption text-ink-muted">
                      {ACCEPTED_FILE_LABEL}, up to {maxUploadMb} MB.
                    </p>
                  </div>
                  <TextField
                    label="Title"
                    required
                    value={fileTitle}
                    onChange={(e) => setFileTitle(e.target.value)}
                  />
                </div>
              ),
            },
            {
              value: "link",
              label: "Paste a link",
              content: (
                <div className="flex flex-col gap-4">
                  <TextField
                    label="Address"
                    type="url"
                    required
                    placeholder="https://"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                  <TextField
                    label="Title"
                    required
                    value={linkTitle}
                    onChange={(e) => setLinkTitle(e.target.value)}
                  />
                </div>
              ),
            },
          ]}
        />
        {error && (
          <p role="alert" className="mt-4 text-table text-ink-danger">
            {error}
          </p>
        )}
      </Sheet>
    </>
  );
}
