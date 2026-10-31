"use client";

import * as Popover from "@radix-ui/react-popover";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { BUILDER_PATH } from "@/components/reports/report-tabs";
import { Button, buttonClass } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import type { ReportDefinition } from "@/lib/schemas/report-definition";
import {
  createSavedReport,
  deleteSavedReport,
  updateSavedReport,
} from "@/server/actions/report-builder";

/** The saved report open in the builder. */
export type OpenReport = {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
};

/** A name typed into a popover: saving a new report, renaming one. */
function NamePopover({
  trigger,
  title,
  submitLabel,
  initial,
  onSubmit,
  primary = false,
}: {
  trigger: string;
  title: string;
  submitLabel: string;
  initial: string;
  onSubmit: (name: string) => Promise<string | null>;
  primary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const problem = await onSubmit(name);
      if (problem) setError(problem);
      else setOpen(false);
    });
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setName(initial);
          setError(null);
        }
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          className={buttonClass(primary ? "primary" : "secondary", "sm")}
        >
          {trigger}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          role="dialog"
          aria-label={title}
          className="z-50 w-80 max-w-[calc(100vw-2rem)] rounded-sheet border border-line bg-surface-raised p-4 shadow-popover"
        >
          <form onSubmit={submit} className="flex flex-col gap-3">
            <TextField
              label="Report name"
              value={name}
              maxLength={120}
              required
              autoFocus
              error={error}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Popover.Close asChild>
                <Button type="button" variant="quiet" size="sm">
                  Cancel
                </Button>
              </Popover.Close>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={pending}
              >
                {submitLabel}
              </Button>
            </div>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * Save, rename, duplicate and delete. The owner changes their own report; anyone else with
 * the Reports tab can open it and duplicate it into one of their own.
 */
export function SavedReportActions({
  report,
  definition,
  dirty,
  memberId,
  onSaved,
}: {
  report: OpenReport | null;
  /** The definition as it stands, or null while it is incomplete. */
  definition: ReportDefinition | null;
  dirty: boolean;
  memberId: string | null;
  onSaved: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const owner = report !== null && report.ownerId === memberId;
  const incomplete = "Finish the report's choices before saving it.";

  async function create(name: string): Promise<string | null> {
    if (!definition) return incomplete;
    const result = await createSavedReport({ name, definition });
    if (!result.ok) return result.error.message;
    toast.show({ title: `Saved "${result.data.name}"` });
    router.push(`${BUILDER_PATH}/${result.data.id}`);
    return null;
  }

  async function rename(name: string): Promise<string | null> {
    if (!report) return null;
    const result = await updateSavedReport({ id: report.id, name });
    if (!result.ok) return result.error.message;
    toast.show({ title: `Renamed to "${result.data.name}"` });
    router.refresh();
    return null;
  }

  function saveChanges() {
    if (!report || !definition) return;
    start(async () => {
      const result = await updateSavedReport({ id: report.id, definition });
      if (!result.ok) {
        toast.show({ title: "Not saved", description: result.error.message });
        return;
      }
      onSaved();
      toast.show({ title: `Saved "${result.data.name}"` });
    });
  }

  function duplicate() {
    if (!report || !definition) return;
    start(async () => {
      const name = `Copy of ${report.name}`.slice(0, 120);
      const result = await createSavedReport({ name, definition });
      if (!result.ok) {
        toast.show({
          title: "Not duplicated",
          description: result.error.message,
        });
        return;
      }
      toast.show({ title: `Saved "${result.data.name}"` });
      router.push(`${BUILDER_PATH}/${result.data.id}`);
    });
  }

  function remove() {
    if (!report) return;
    start(async () => {
      const result = await deleteSavedReport({ id: report.id });
      if (!result.ok) {
        toast.show({ title: "Not deleted", description: result.error.message });
        return;
      }
      const { name, definition: kept } = result.data;
      router.push(BUILDER_PATH);
      toast.show({
        title: `Deleted "${name}"`,
        onUndo: async () => {
          const back = await createSavedReport({ name, definition: kept });
          if (back.ok) router.push(`${BUILDER_PATH}/${back.data.id}`);
          else
            toast.show({
              title: "Not restored",
              description: back.error.message,
            });
        },
      });
    });
  }

  if (!report)
    return (
      <div className="flex flex-wrap gap-2">
        <NamePopover
          trigger="Save report"
          title="Save report"
          submitLabel="Save report"
          initial=""
          primary
          onSubmit={create}
        />
      </div>
    );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {owner && (
          <>
            <Button
              variant="primary"
              size="sm"
              disabled={!dirty || !definition || pending}
              onClick={saveChanges}
            >
              {dirty ? "Save changes" : "Saved"}
            </Button>
            <NamePopover
              trigger="Rename"
              title="Rename report"
              submitLabel="Rename"
              initial={report.name}
              onSubmit={rename}
            />
          </>
        )}
        <Button
          variant="secondary"
          size="sm"
          disabled={!definition || pending}
          onClick={duplicate}
        >
          Duplicate
        </Button>
        {owner && (
          <Button variant="quiet" size="sm" disabled={pending} onClick={remove}>
            Delete
          </Button>
        )}
      </div>
      {!owner && (
        <p className="text-caption text-ink-muted">
          Saved by {report.ownerName}. Duplicate it to keep changes of your own.
        </p>
      )}
    </div>
  );
}
