"use client";

import { useState, useTransition } from "react";
import { useFocusInvalid } from "@/components/forms/use-focus-invalid";
import { Button, type ButtonSize } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextArea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { requestUpdate } from "@/server/actions/update-requests";

/**
 * "Request update" on an initiative page (task 5.3). Asks the initiative's owners for a
 * progress update, with an optional note. Render it only when
 * `canRequestUpdate(access, initiative)` is true and the person has no pending request; the
 * database enforces it either way.
 */
export function RequestUpdateButton({
  initiativeId,
  initiativeRef,
  title,
  size = "md",
  nameRecord = false,
  variant = "secondary",
}: {
  initiativeId: string;
  initiativeRef: string;
  title: string;
  size?: ButtonSize;
  /** In a list of many: the accessible name says which initiative ("Request update on INI-0042"). */
  nameRecord?: boolean;
  variant?: "secondary" | "ghost";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={() => setOpen(true)}
        aria-label={
          nameRecord ? `Request update on ${initiativeRef}` : undefined
        }
      >
        Request update
      </Button>
      <RequestUpdateDialog
        open={open}
        onOpenChange={setOpen}
        initiativeId={initiativeId}
        initiativeRef={initiativeRef}
        title={title}
      />
    </>
  );
}

function RequestUpdateDialog({
  open,
  onOpenChange: setOpen,
  initiativeId,
  initiativeRef,
  title,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initiativeId: string;
  initiativeRef: string;
  title: string;
}) {
  const toast = useToast();
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const formRef = useFocusInvalid(fieldErrors);
  const [pending, start] = useTransition();

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setError(null);
      setFieldErrors({});
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await requestUpdate({ initiativeId, message });
      if (!result.ok) {
        setError(result.error.message);
        setFieldErrors(result.error.fieldErrors ?? {});
        return;
      }
      setOpen(false);
      setMessage("");
      toast.show({ title: `Update requested on ${initiativeRef}` });
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Request an update on ${initiativeRef}?`}
      description={`The owners of ${title} are notified. The request clears by itself when they post an update.`}
      footer={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="request-update"
            variant="primary"
            disabled={pending}
          >
            {pending ? "Sending" : "Send request"}
          </Button>
        </>
      }
    >
      <form
        ref={formRef}
        id="request-update"
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4"
      >
        <TextArea
          label="Note (optional)"
          rows={3}
          autoFocus
          hint="What do you need to know? For example, a date for the next committee meeting."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          error={fieldErrors.message?.[0]}
        />
        {error && (
          <p role="alert" className="text-table text-ink-danger">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
