"use client";

import { useRouter } from "next/navigation";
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
import type { RecordType } from "@/lib/record-types";
import { createClient } from "@/lib/supabase/browser";
import {
  attachLink,
  attachUploadedFile,
  discardUpload,
  prepareDocumentUpload,
} from "@/server/actions/documents";

const titleFromName = (name: string) =>
  name
    .replace(/\.[A-Za-z0-9]{1,5}$/, "")
    .replace(/[_]+/g, " ")
    .trim();

/**
 * "Attach a document": upload a file (straight to Storage under the user's session) or
 * paste a link. Either way the document is attached to `self` and shows on its page.
 */
export function AttachDocument({
  self,
  maxUploadMb,
}: {
  self: { type: RecordType; id: string };
  maxUploadMb: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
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
    router.refresh();
  }

  async function submitFile() {
    if (!file) return setError("Choose a file to upload.");
    const problem = problemWith(file);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const prepared = await prepareDocumentUpload({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      });
      if (!prepared.ok) return setError(prepared.error.message);
      const { documentId, path, mimeType } = prepared.data;
      const { error: uploadError } = await createClient()
        .storage.from(DOCUMENT_BUCKET)
        .upload(path, file, { contentType: mimeType, upsert: false });
      if (uploadError)
        return setError(`The upload failed: ${uploadError.message}`);
      const saved = await attachUploadedFile({
        documentId,
        fileName: safeFileName(file.name),
        title: fileTitle,
        to: self,
      });
      if (!saved.ok) {
        await discardUpload(path);
        return setError(saved.error.message);
      }
      done("Document attached");
    } finally {
      setBusy(false);
    }
  }

  async function submitLink() {
    setBusy(true);
    setError(null);
    try {
      const saved = await attachLink({ title: linkTitle, url, to: self });
      if (!saved.ok) return setError(saved.error.message);
      done("Link attached");
    } finally {
      setBusy(false);
    }
  }

  const uploading = tab === "file";
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Attach document
      </Button>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (busy) return;
          setOpen(next);
          if (!next) reset();
        }}
        title="Attach a document"
        description="It is added to this record and readable by everyone who can see it."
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
