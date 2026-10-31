"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { TextField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { cx } from "@/lib/cx";
import { createTask } from "@/server/actions/tasks";

type TaskLink = { initiativeId?: string; communicationId?: string };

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
  link?: TaskLink;
  canAdd: boolean;
  label?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  if (!canAdd) return null;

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
    <NextActionForm
      label={label}
      members={members}
      defaultOwnerId={defaultOwnerId}
      link={link}
      className="px-4 py-3 sm:max-w-md sm:px-5"
      onAdded={(ref) => {
        setAdded(ref);
        setOpen(false);
        router.refresh();
      }}
      onCancel={() => setOpen(false)}
    />
  );
}

/**
 * The next-action fields and their save, on their own: inline above, and in the +New
 * sheet as "Add follow-up" (with `stickyActions` and a starting title and due date).
 */
export function NextActionForm({
  label,
  members,
  defaultOwnerId,
  link,
  defaultTitle = "",
  defaultDueDate = null,
  submitLabel = "Add",
  stickyActions = false,
  className,
  onAdded,
  onCancel,
}: {
  /** The form's accessible name. */
  label: string;
  members: { id: string; name: string }[];
  defaultOwnerId: string | null;
  link?: TaskLink;
  defaultTitle?: string;
  defaultDueDate?: string | null;
  submitLabel?: string;
  stickyActions?: boolean;
  className?: string;
  onAdded: (ref: string) => void;
  onCancel: () => void;
}) {
  const [pending, start] = useTransition();
  const [title, setTitle] = useState(defaultTitle);
  const [ownerId, setOwnerId] = useState(defaultOwnerId ?? "");
  const [dueDate, setDueDate] = useState<string | null>(defaultDueDate);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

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
      onAdded(result.data.ref);
    });
  }

  return (
    <form
      onSubmit={submit}
      aria-label={label}
      className={cx("flex flex-col gap-3", className)}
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
      <div
        className={
          stickyActions
            ? "sticky bottom-0 z-10 -mx-4 -mb-4 mt-1 flex items-center gap-3 border-t border-line bg-surface-raised px-4 py-3 sm:-mx-5 sm:px-5"
            : "flex items-center gap-2"
        }
      >
        <Button
          type="submit"
          variant="primary"
          disabled={pending || !title.trim() || !ownerId || !dueDate}
        >
          {pending ? "Saving" : submitLabel}
        </Button>
        <Button
          variant={stickyActions ? "secondary" : "quiet"}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
