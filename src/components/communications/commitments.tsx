"use client";

import { useState, useTransition } from "react";
import { useFocusInvalid } from "@/components/forms/use-focus-invalid";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { TextField } from "@/components/ui/field";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import {
  COMMITMENT_PARTY_LABELS,
  type CommitmentStatus,
} from "@/lib/communications";
import { formatDateWeekday } from "@/lib/dates";
import {
  addCommitment,
  setCommitmentStatus,
} from "@/server/actions/communications";
import type { CommunicationRecord } from "@/server/queries/communications";

type Commitment = CommunicationRecord["commitments"][number];

/**
 * Commitments by either party: who promised what, and by when. Open ones sort first and an
 * overdue one is marked; each can be marked fulfilled or dropped, with Undo. They also show
 * on the contact's and department's pages while open.
 */
export function Commitments({
  record,
  canEdit,
  today,
}: {
  record: CommunicationRecord;
  canEdit: boolean;
  /** Today in SGA's time zone ("2026-10-30"). */
  today: string;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [party, setParty] = useState<"sga" | "external">("external");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const formRef = useFocusInvalid(fieldErrors);

  const sorted = [...record.commitments].sort(
    (a, b) =>
      Number(a.status !== "open") - Number(b.status !== "open") ||
      (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
  );
  const openCount = record.commitments.filter(
    (c) => c.status === "open",
  ).length;

  function change(c: Commitment, status: CommitmentStatus, undo = true) {
    start(async () => {
      const result = await setCommitmentStatus({ id: c.id, status });
      if (!result.ok) return setError(result.error.message);
      setError(null);
      if (undo)
        toast.show({
          title:
            status === "fulfilled"
              ? "Marked fulfilled"
              : status === "dropped"
                ? "Marked dropped"
                : "Reopened",
          onUndo: () => change(c, c.status, false),
        });
    });
  }

  function add(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await addCommitment({
        communicationId: record.id,
        party,
        description,
        dueDate: dueDate ?? "",
      });
      if (!result.ok) {
        setError(result.error.message);
        setFieldErrors(result.error.fieldErrors ?? {});
        return;
      }
      setError(null);
      setFieldErrors({});
      setDescription("");
      setDueDate(null);
      setOpen(false);
    });
  }

  return (
    <Panel aria-labelledby="commitments">
      <PanelHeading
        id="commitments"
        aside={<span className="tabular-nums">{openCount} open</span>}
      >
        Commitments
      </PanelHeading>
      {error && !open && (
        <p
          role="alert"
          className="px-4 pt-3 text-table text-ink-danger sm:px-5"
        >
          {error}
        </p>
      )}
      {sorted.length === 0 ? (
        <p className="px-4 py-3 text-table text-ink-muted sm:px-5">
          No commitments. Record what either side promised and by when.
        </p>
      ) : (
        <ul className="divide-y divide-line" data-testid="commitments">
          {sorted.map((c) => {
            const late = c.status === "open" && c.dueDate && c.dueDate < today;
            return (
              <li
                key={c.id}
                data-testid="commitment"
                className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <p
                    className={
                      c.status === "open"
                        ? "text-body text-ink"
                        : "text-body text-ink-muted line-through"
                    }
                  >
                    {c.description}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-muted">
                    <span>{COMMITMENT_PARTY_LABELS[c.party]}</span>
                    {c.dueDate && (
                      <span className="tabular-nums">
                        Due {formatDateWeekday(c.dueDate)}
                      </span>
                    )}
                    {late && (
                      <StatusBadge kind="attention" label="Overdue" size="sm" />
                    )}
                    {c.status === "fulfilled" && (
                      <StatusBadge kind="done" label="Fulfilled" size="sm" />
                    )}
                    {c.status === "dropped" && (
                      <StatusBadge
                        kind="discontinued"
                        label="Dropped"
                        size="sm"
                      />
                    )}
                  </p>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-1">
                    {c.status === "open" ? (
                      <>
                        <Button
                          size="sm"
                          variant="quiet"
                          disabled={pending}
                          aria-label={`Mark fulfilled: ${c.description}`}
                          onClick={() => change(c, "fulfilled")}
                        >
                          Fulfilled
                        </Button>
                        <Button
                          size="sm"
                          variant="quiet"
                          disabled={pending}
                          aria-label={`Drop: ${c.description}`}
                          onClick={() => change(c, "dropped")}
                        >
                          Drop
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="quiet"
                        disabled={pending}
                        aria-label={`Reopen: ${c.description}`}
                        onClick={() => change(c, "open")}
                      >
                        Reopen
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canEdit && !open && (
        <div className="border-t border-line px-4 py-3 sm:px-5">
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
            Add a commitment
          </Button>
        </div>
      )}
      {canEdit && open && (
        <form
          ref={formRef}
          onSubmit={add}
          aria-label="Add a commitment"
          noValidate
          className="flex flex-col gap-3 border-t border-line px-4 py-3 sm:max-w-lg sm:px-5"
        >
          <Select
            label="Who committed"
            value={party}
            onValueChange={(v) => setParty(v as "sga" | "external")}
            options={[
              { value: "external", label: COMMITMENT_PARTY_LABELS.external },
              { value: "sga", label: COMMITMENT_PARTY_LABELS.sga },
            ]}
          />
          <TextField
            label="What was promised"
            required
            autoFocus
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            error={fieldErrors.description?.[0]}
          />
          <DatePicker
            label="Due date"
            warnPast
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
              disabled={pending || !description.trim()}
            >
              Add
            </Button>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
