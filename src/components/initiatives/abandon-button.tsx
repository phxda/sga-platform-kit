"use client";

import { useEffect, useState, useTransition } from "react";
import { useFocusInvalid } from "@/components/forms/use-focus-invalid";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextArea } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import {
  abandonInitiative,
  countOpenNextActions,
} from "@/server/actions/initiatives";

/**
 * The only "delete" (D7): asks for a short reason and an outcome, then marks the initiative
 * Abandoned / Discontinued. The record stays. Render it only when
 * `canAbandonInitiative(access, initiative)` is true and the initiative is open; the
 * database enforces it either way.
 */
export function AbandonButton(props: {
  initiativeId: string;
  initiativeRef: string;
  title: string;
  outcomes: { id: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Abandon
      </Button>
      <AbandonDialog {...props} open={open} onOpenChange={setOpen} />
    </>
  );
}

/**
 * The Abandon dialog on its own, for callers that open it from elsewhere (the kanban asks
 * for the same reason and outcome when a card is dropped on the Abandoned column).
 */
export function AbandonDialog({
  open,
  onOpenChange: setOpen,
  initiativeId,
  initiativeRef,
  title,
  outcomes,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initiativeId: string;
  initiativeRef: string;
  title: string;
  outcomes: { id: string; label: string }[];
}) {
  const toast = useToast();
  const [outcomeId, setOutcomeId] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const formRef = useFocusInvalid(fieldErrors);
  const [pending, start] = useTransition();
  const [openTasks, setOpenTasks] = useState(0);

  useEffect(() => {
    if (!open) return;
    let current = true;
    void countOpenNextActions(initiativeId).then((count) => {
      if (current) setOpenTasks(count);
    });
    return () => {
      current = false;
    };
  }, [open, initiativeId]);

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
      const result = await abandonInitiative({
        id: initiativeId,
        outcomeId,
        reason,
      });
      if (!result.ok) {
        setError(result.error.message);
        setFieldErrors(result.error.fieldErrors ?? {});
        return;
      }
      setOpen(false);
      setOutcomeId("");
      setReason("");
      toast.show({ title: `${initiativeRef} abandoned` });
    });
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={`Abandon ${initiativeRef}?`}
        description={`${title} stays in the record, marked Abandoned / Discontinued, with the reason you give. Nothing is deleted.`}
        footer={
          <>
            <Button variant="quiet" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="abandon-initiative"
              variant="danger"
              disabled={pending}
            >
              {pending ? "Abandoning" : "Abandon initiative"}
            </Button>
          </>
        }
      >
        <form
          ref={formRef}
          id="abandon-initiative"
          onSubmit={submit}
          noValidate
          className="flex flex-col gap-4"
        >
          <p role="status" className="text-table text-ink empty:hidden">
            {openTasks > 0 &&
              `This cancels ${openTasks === 1 ? "its open next action" : `its ${openTasks} open next actions`}. Reopening the initiative later doesn't bring ${openTasks === 1 ? "it" : "them"} back.`}
          </p>
          <TextArea
            label="Reason"
            required
            rows={3}
            autoFocus
            hint="A sentence or two for whoever picks this up later."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            error={fieldErrors.reason?.[0]}
          />
          <Select
            label="Outcome"
            required
            placeholder="Choose an outcome"
            value={outcomeId}
            onValueChange={setOutcomeId}
            options={outcomes.map((o) => ({ value: o.id, label: o.label }))}
            error={fieldErrors.outcomeId?.[0]}
          />
          {error && (
            <p role="alert" className="text-table text-ink-danger">
              {error}
            </p>
          )}
        </form>
      </Dialog>
    </>
  );
}
