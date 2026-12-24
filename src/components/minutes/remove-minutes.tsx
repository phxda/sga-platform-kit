"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { removeMinutes } from "@/server/actions/minutes";

/**
 * "Remove minutes" for Leadership (task 15.1): a button and a confirmation that says exactly
 * what goes. Tasks and initiatives already made from accepted suggestions are kept, and the
 * dialog says so. Only rendered for a person who may remove; the database refuses anyone else.
 */
export function RemoveMinutes({
  minutesId,
  title,
  hasFile,
  suggestionCount,
  acceptedCount,
}: {
  minutesId: string;
  title: string;
  hasFile: boolean;
  suggestionCount: number;
  acceptedCount: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const result = await removeMinutes({ minutesId });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      toast.show(
        result.data.fileRemoved
          ? { title: "Minutes removed" }
          : {
              title: "Minutes removed",
              description:
                "The stored file could not be deleted. Tell an administrator.",
            },
      );
      setOpen(false);
      router.push(`/committees/${result.data.committeeId}?tab=minutes`);
      // Not for the data: without it Next's screen-reader announcement keeps the removed title.
      router.refresh();
    } catch {
      setError("Something went wrong. Nothing was changed; try again.");
    } finally {
      setBusy(false);
    }
  }

  const suggestions =
    suggestionCount === 0
      ? "no suggested action items"
      : `${suggestionCount} suggested action ${suggestionCount === 1 ? "item" : "items"} (pending and decided)`;

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        Remove minutes
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => !busy && setOpen(next)}
        title="Remove these minutes?"
        description={`“${title}” will be removed for everyone. This can't be undone.`}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Keep minutes
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void remove()}
            >
              {busy ? "Removing..." : "Remove minutes"}
            </Button>
          </>
        }
      >
        <p className="text-table text-ink">Removing deletes:</p>
        <ul className="list-disc pb-2 pl-5 text-table text-ink">
          <li>the minutes themselves</li>
          <li>{suggestions}</li>
          {hasFile && <li>the uploaded file</li>}
        </ul>
        <p className="pb-2 text-table text-ink-muted">
          {acceptedCount > 0
            ? `The ${acceptedCount} ${acceptedCount === 1 ? "task or initiative" : "tasks and initiatives"} already created from these minutes stay, with their source line kept as text.`
            : "No tasks or initiatives were created from these minutes."}{" "}
          The removal is recorded in the audit history.
        </p>
        {error && (
          <p role="alert" className="pb-2 text-table text-ink-danger">
            {error}
          </p>
        )}
      </Dialog>
    </>
  );
}
