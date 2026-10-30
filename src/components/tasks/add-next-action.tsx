"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { TextField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { createTask } from "@/server/actions/tasks";

/**
 * Inline "Add next action": a title, a person responsible and a due date, linked to the
 * record it sits on. Usable from any record page; pass the link for an initiative or a
 * communication, or none for a standalone task (a contact or department page).
 * `canAdd` is `can(access, "log_records")`; RLS enforces it regardless.
 */
export function AddNextAction({
  members,
  defaultOwnerId,
  link,
  canAdd,
  label = "Add next action",
}: {
  members: { id: string; name: string }[];
  defaultOwnerId: string | null;
  link?: { initiativeId?: string; communicationId?: string };
  canAdd: boolean;
  label?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [ownerId, setOwnerId] = useState(defaultOwnerId ?? "");
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [added, setAdded] = useState<string | null>(null);

  if (!canAdd) return null;

  function reset() {
    setTitle("");
    setOwnerId(defaultOwnerId ?? "");
    setDueDate(null);
    setError(null);
    setFieldErrors({});
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await createTask({
        title,
        ownerId,
        dueDate: dueDate ?? "",
        initiativeId: link?.initiativeId,
        communicationId: link?.communicationId,
      });
      if (!result.ok) {
        setError(result.error.message);
        setFieldErrors(result.error.fieldErrors ?? {});
        return;
      }
      setAdded(result.data.ref);
      reset();
      setOpen(false);
      router.refresh();
    });
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setAdded(null);
            setOpen(true);
          }}
        >
          {label}
        </Button>
        {added && (
          <p role="status" className="text-table text-ink-muted">
            Added {added}.
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label={label}
      className="flex flex-col gap-3 px-4 py-3 sm:max-w-md sm:px-5"
    >
      <TextField
        label="Next action"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        error={fieldErrors.title?.[0]}
        maxLength={200}
        autoFocus
      />
      <Select
        label="Responsible"
        placeholder="Choose a member"
        value={ownerId}
        onValueChange={setOwnerId}
        options={members.map((m) => ({ value: m.id, label: m.name }))}
        error={fieldErrors.ownerId?.[0]}
      />
      <DatePicker
        label="Due date"
        value={dueDate}
        onValueChange={setDueDate}
        error={fieldErrors.dueDate?.[0]}
      />
      {error && !Object.keys(fieldErrors).length && (
        <p role="alert" className="text-table text-ink-danger">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button
          type="submit"
          variant="primary"
          disabled={pending || !title.trim() || !ownerId || !dueDate}
        >
          Add
        </Button>
        <Button
          variant="quiet"
          onClick={() => {
            reset();
            setOpen(false);
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
