"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useFocusInvalid } from "@/components/forms/use-focus-invalid";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { TextArea, TextField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { formatBytes, resolveMimeType, safeFileName } from "@/lib/documents";
import { DOCUMENT_BUCKET } from "@/lib/documents";
import { formatDate } from "@/lib/dates";
import {
  MINUTES_MAX_BYTES,
  MINUTES_MAX_CHARS,
  MINUTES_PRIVACY_NOTE,
  MINUTES_UNAVAILABLE,
  MINUTES_UNSUPPORTED_MESSAGE,
} from "@/lib/minutes";
import {
  discardUpload,
  prepareDocumentUpload,
} from "@/server/actions/documents";
import { processMinutes } from "@/server/actions/minutes";
import type { MinutesUploadData } from "@/server/queries/minutes";

/** What the file chooser offers: the types minutes can be read from. */
const MINUTES_FILE_ACCEPT = ".pdf,.docx,.txt";
const MINUTES_FILE_LABEL = "PDF, Word (.docx) or plain text";

type Stage = "idle" | "uploading" | "reading";

/** A short title when none is typed: "Academic Affairs minutes, Oct 3, 2026". */
function defaultTitle(committee: string, meetingDate: string) {
  return `${committee} minutes, ${formatDate(meetingDate)}`;
}

/**
 * Choose the committee and meeting date, give the minutes as a file or as pasted text, and
 * have the action items found. Nothing is created from them here: the review screen the
 * person lands on asks them to accept each item.
 */
export function UploadMinutes({
  data,
  defaultCommitteeId,
  onCancel,
  onDone,
  stickyActions = false,
}: {
  data: MinutesUploadData;
  defaultCommitteeId?: string;
  onCancel?: () => void;
  /** Runs once the minutes are saved, before the review opens (a sheet closes itself). */
  onDone?: () => void;
  stickyActions?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [committeeId, setCommitteeId] = useState(
    data.committees.some((c) => c.id === defaultCommitteeId)
      ? (defaultCommitteeId ?? "")
      : "",
  );
  const [meetingDate, setMeetingDate] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [tab, setTab] = useState("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [stage, setStage] = useState<Stage>("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const formRef = useFocusInvalid(errors);
  const [failure, setFailure] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const busy = stage !== "idle";

  if (!data.available)
    return (
      <p role="status" className="max-w-[68ch] text-table text-ink-muted">
        {MINUTES_UNAVAILABLE}
      </p>
    );

  function fileProblem(next: File): string | null {
    const type = resolveMimeType(next.name, next.type);
    const ok =
      type === "application/pdf" ||
      type === "text/plain" ||
      type ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (!ok) return MINUTES_UNSUPPORTED_MESSAGE;
    if (next.size === 0) return "That file is empty.";
    if (next.size > Math.min(data.maxUploadMb * 1024 * 1024, MINUTES_MAX_BYTES))
      return `That file is ${formatBytes(next.size)}. Files can be up to ${Math.min(data.maxUploadMb, MINUTES_MAX_BYTES / 1024 / 1024)} MB.`;
    return null;
  }

  async function submit() {
    const next: Record<string, string> = {};
    if (!committeeId) next.committee = "Choose a committee";
    if (!meetingDate) next.date = "Enter the meeting date";
    if (tab === "file") {
      if (!file) next.source = "Choose a file to read";
      else {
        const problem = fileProblem(file);
        if (problem) next.source = problem;
      }
    } else if (!text.trim()) next.source = "Paste the minutes' text";
    else if (text.length > MINUTES_MAX_CHARS)
      next.source = `Keep the text under ${MINUTES_MAX_CHARS.toLocaleString("en-US")} characters`;
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length > 0 || !meetingDate) return;

    const committee = data.committees.find((c) => c.id === committeeId);
    const finalTitle =
      title.trim() || defaultTitle(committee?.name ?? "Committee", meetingDate);
    let uploadedPath: string | null = null;
    try {
      let source:
        | { kind: "text"; text: string }
        | { kind: "file"; documentId: string; fileName: string };
      if (tab === "file" && file) {
        setStage("uploading");
        const prepared = await prepareDocumentUpload({
          fileName: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
        });
        if (!prepared.ok) return setFailure(prepared.error.message);
        const { documentId, path, mimeType } = prepared.data;
        const { createClient } = await import("@/lib/supabase/browser");
        const { error: uploadError } = await createClient()
          .storage.from(DOCUMENT_BUCKET)
          .upload(path, file, { contentType: mimeType, upsert: false });
        if (uploadError)
          return setFailure(`The upload failed: ${uploadError.message}`);
        uploadedPath = path;
        source = {
          kind: "file",
          documentId,
          fileName: safeFileName(file.name),
        };
      } else {
        source = { kind: "text", text };
      }
      setStage("reading");
      const result = await processMinutes({
        committeeId,
        meetingDate,
        title: finalTitle,
        source,
      });
      if (!result.ok) {
        if (uploadedPath) await discardUpload(uploadedPath);
        const fields = result.error.fieldErrors ?? {};
        setErrors({
          ...(fields.committeeId && { committee: fields.committeeId[0]! }),
          ...(fields.meetingDate && { date: fields.meetingDate[0]! }),
        });
        return setFailure(result.error.message);
      }
      const { taskCount, initiativeCount } = result.data;
      const found = taskCount + initiativeCount;
      toast.show({
        title:
          found === 0
            ? "No action items found"
            : `Found ${found} action ${found === 1 ? "item" : "items"} to review`,
      });
      onDone?.();
      router.push(`/minutes/${result.data.minutesId}`);
    } catch {
      if (uploadedPath)
        await discardUpload(uploadedPath).catch(() => undefined);
      setFailure(
        "Something went wrong and nothing was saved. Check your connection and try again.",
      );
    } finally {
      setStage("idle");
    }
  }

  return (
    <form
      ref={formRef}
      noValidate
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-4"
    >
      <Select
        label="Committee"
        required
        placeholder="Choose a committee"
        value={committeeId}
        onValueChange={(id) => setCommitteeId(id)}
        options={data.committees.map((c) => ({ value: c.id, label: c.name }))}
        disabled={busy}
        error={errors.committee}
      />
      <DatePicker
        label="Meeting date"
        required
        value={meetingDate}
        onValueChange={setMeetingDate}
        hint="Dates like “next Friday” in the minutes are worked out from this day."
        error={errors.date}
      />
      <TextField
        label="Title"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={200}
        disabled={busy}
        hint="Optional. Left blank, it reads like “Academic Affairs minutes, Oct 3, 2026”."
      />
      <div className="flex flex-col gap-1.5">
        <span className="text-table font-semibold text-ink">
          The minutes{" "}
          <span className="font-normal text-ink-muted">(required)</span>
        </span>
        <Tabs
          label="How to give the minutes"
          value={tab}
          onValueChange={(next) => {
            setTab(next);
            setErrors((current) => ({ ...current, source: "" }));
          }}
          items={[
            {
              value: "file",
              label: "Upload a file",
              content: (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="minutes-file"
                    className="text-table font-semibold text-ink"
                  >
                    File
                  </label>
                  <input
                    id="minutes-file"
                    ref={fileInput}
                    type="file"
                    accept={MINUTES_FILE_ACCEPT}
                    disabled={busy}
                    aria-invalid={errors.source ? true : undefined}
                    aria-describedby="minutes-file-hint"
                    onChange={(event) => {
                      setFile(event.target.files?.[0] ?? null);
                      setErrors((current) => ({ ...current, source: "" }));
                    }}
                    className="max-w-full text-table text-ink file:mr-3 file:h-9 file:rounded-control file:border file:border-line-strong file:bg-surface file:px-3.5 file:text-table file:font-semibold"
                  />
                  <p
                    id="minutes-file-hint"
                    className="text-caption text-ink-muted"
                  >
                    {MINUTES_FILE_LABEL}, up to{" "}
                    {Math.min(
                      data.maxUploadMb,
                      MINUTES_MAX_BYTES / 1024 / 1024,
                    )}{" "}
                    MB. A scan needs to be a PDF.
                  </p>
                </div>
              ),
            },
            {
              value: "text",
              label: "Paste text",
              content: (
                <TextArea
                  label="Minutes text"
                  rows={8}
                  value={text}
                  disabled={busy}
                  onChange={(event) => {
                    setText(event.target.value);
                    setErrors((current) => ({ ...current, source: "" }));
                  }}
                  aria-invalid={errors.source ? true : undefined}
                />
              ),
            },
          ]}
        />
        {errors.source && (
          <p role="alert" className="text-caption text-ink-danger">
            {errors.source}
          </p>
        )}
      </div>
      <p
        data-testid="minutes-privacy-note"
        className="max-w-[68ch] text-caption text-ink-muted"
      >
        {MINUTES_PRIVACY_NOTE}
      </p>
      {busy && (
        <div role="status" className="flex flex-col gap-1.5">
          <p className="text-table font-semibold text-ink">
            {stage === "uploading"
              ? "Uploading the file"
              : "Reading the minutes. This can take a minute or two."}
          </p>
          <progress
            aria-label={
              stage === "uploading" ? "Uploading" : "Reading the minutes"
            }
            className="h-2 w-full accent-brand"
          />
        </div>
      )}
      {failure && (
        <p role="alert" className="text-table text-ink-danger">
          {failure}
        </p>
      )}
      <div
        className={
          stickyActions
            ? "sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-line bg-surface-raised px-4 py-3 sm:-mx-5 sm:px-5"
            : "flex flex-wrap justify-end gap-2"
        }
      >
        {onCancel && (
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Working..." : "Find action items"}
        </Button>
      </div>
    </form>
  );
}
