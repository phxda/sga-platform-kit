"use client";

import { UploadIcon } from "@radix-ui/react-icons";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  AUTOFILL_ACCEPT,
  AUTOFILL_FAILED_MESSAGE,
  type AutofillSuggestion,
} from "@/lib/autofill";
import { autofillCommunication } from "@/server/actions/autofill";

/**
 * "Fill from screenshot or PDF": offered only when autofill is on. It sends the file to the
 * server, hands the suggestions to the form and says what to check. Nothing is saved; if the
 * call fails the form is left exactly as it was.
 */
export function AutofillUpload({
  onSuggestion,
}: {
  onSuggestion: (suggestion: AutofillSuggestion) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const result = await autofillCommunication(body);
      if (!result.ok) {
        setMessage({ tone: "error", text: result.error.message });
        return;
      }
      const s = result.data;
      onSuggestion(s);
      setMessage({
        tone: "ok",
        text: s.contactId
          ? "Filled from the file. Check every field before you log it."
          : `Filled from the file. ${s.contactHint ? `It names ${s.contactHint}, who isn't matched to a contact: choose one.` : "Choose the contact."} Check every field before you log it.`,
      });
    } catch {
      setMessage({ tone: "error", text: AUTOFILL_FAILED_MESSAGE });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <input
        ref={input}
        type="file"
        accept={AUTOFILL_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label="Screenshot or PDF to fill the form from"
        data-testid="autofill-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <Button
        size="sm"
        variant="secondary"
        className="self-start"
        leadingIcon={<UploadIcon aria-hidden="true" />}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {busy ? "Reading the file" : "Fill from screenshot or PDF"}
      </Button>
      <p
        role={message?.tone === "error" ? "alert" : "status"}
        className={
          message?.tone === "error"
            ? "text-table text-ink-danger"
            : "text-table text-ink-muted"
        }
      >
        {message?.text}
      </p>
    </div>
  );
}
