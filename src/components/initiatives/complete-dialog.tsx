"use client";

import { useState, useTransition } from "react";
import { useFocusInvalid } from "@/components/forms/use-focus-invalid";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextArea } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { editInitiativeField } from "@/server/actions/initiative-page";

/**
 * Completing an initiative needs an outcome and an explanation (the outcome rule, SG001).
 * The kanban opens this when a card is dropped on a Completed column; the status is saved
 * with the outcome in one step, so a half-finished close never reaches the record.
 */
export function CompleteDialog({
  open,
  onOpenChange,
  initiative,
  status,
  outcomes,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initiative: {
    id: string;
    ref: string;
    title: string;
    outcomeId: string | null;
    outcomeExplanation: string | null;
  };
  status: { id: string; label: string };
  outcomes: { id: string; label: string }[];
}) {
  const toast = useToast();
  const [outcomeId, setOutcomeId] = useState(initiative.outcomeId ?? "");
  const [explanation, setExplanation] = useState(
    initiative.outcomeExplanation ?? "",
  );
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const formRef = useFocusInvalid(fieldErrors);
  const [pending, start] = useTransition();

  function close(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setError(null);
      setFieldErrors({});
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await editInitiativeField({
        id: initiative.id,
        field: "status",
        statusId: status.id,
        outcomeId,
        outcomeExplanation: explanation,
      });
      if (!result.ok) {
        setError(result.error.message);
        setFieldErrors(result.error.fieldErrors ?? {});
        return;
      }
      onOpenChange(false);
      toast.show({ title: `${initiative.ref} moved to ${status.label}` });
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title={`Complete ${initiative.ref}?`}
      description={`${initiative.title} moves to ${status.label}. Say how it went so whoever picks this up later knows.`}
      footer={
        <>
          <Button variant="quiet" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="complete-initiative"
            variant="primary"
            disabled={pending}
          >
            {pending ? "Completing" : `Move to ${status.label}`}
          </Button>
        </>
      }
    >
      <form
        ref={formRef}
        id="complete-initiative"
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4"
      >
        <Select
          label="Outcome"
          required
          placeholder="Choose an outcome"
          value={outcomeId}
          onValueChange={setOutcomeId}
          options={outcomes.map((o) => ({ value: o.id, label: o.label }))}
          error={fieldErrors.outcomeId?.[0]}
        />
        <TextArea
          label="Outcome explanation"
          required
          rows={3}
          hint="What was delivered, and how did it go?"
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          error={fieldErrors.outcomeExplanation?.[0]}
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
