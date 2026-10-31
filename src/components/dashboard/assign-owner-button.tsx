"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  MemberOrCommitteePicker,
  type Assignee,
} from "@/components/ui/combobox";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { editInitiativeField } from "@/server/actions/initiative-page";

/**
 * "Assign owner" on the dashboard (task 6.2): gives an initiative without an owner a lead,
 * through the same owners edit as the initiative page (editInitiativeField, the
 * update_initiative RPC), so the same permissions apply. Supporters stay; former leads who
 * are no longer active stay listed after the new lead. Render it only when
 * `canEditInitiative` is true; the database enforces it either way.
 */
export function AssignOwnerButton({
  initiativeId,
  initiativeRef,
  title,
  formerLeads,
  supporters,
  assignees,
}: {
  initiativeId: string;
  initiativeRef: string;
  title: string;
  /** Owner keys ("member:<id>") of the leads who no longer count. */
  formerLeads: string[];
  /** Owner keys of the supporters, kept as they are. */
  supporters: string[];
  /** Who can lead: active members and committees, as owner keys. */
  assignees: Assignee[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [lead, setLead] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const taken = new Set([...formerLeads, ...supporters]);

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setLead(null);
      setError(null);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!lead) {
      setError("Choose who will lead this initiative.");
      return;
    }
    start(async () => {
      const result = await editInitiativeField({
        id: initiativeId,
        field: "owners",
        lead,
        coLeads: formerLeads,
        supporters,
      });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      const name = assignees.find((a) => a.id === lead)?.name ?? "the new lead";
      onOpenChange(false);
      toast.show({ title: `${initiativeRef} is now led by ${name}` });
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setOpen(true)}
        aria-label={`Assign owner to ${initiativeRef}`}
      >
        Assign owner
      </Button>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={`Assign an owner to ${initiativeRef}`}
        description={`${title} has no active lead. Choose a member or committee to lead it.`}
        footer={
          <>
            <Button variant="quiet" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form={`assign-owner-${initiativeId}`}
              variant="primary"
              disabled={pending}
            >
              {pending ? "Saving" : "Assign owner"}
            </Button>
          </>
        }
      >
        <form
          id={`assign-owner-${initiativeId}`}
          onSubmit={submit}
          noValidate
          className="flex flex-col gap-4 pb-1"
        >
          <MemberOrCommitteePicker
            label="Lead"
            required
            assignees={assignees.filter((a) => !taken.has(a.id))}
            value={lead}
            onValueChange={(id) => {
              setLead(id);
              setError(null);
            }}
            error={error ?? undefined}
          />
        </form>
      </Dialog>
    </>
  );
}
