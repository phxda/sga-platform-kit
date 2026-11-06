"use client";

import { PlusIcon } from "@radix-ui/react-icons";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RecordForm } from "@/components/forms/record-form";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { TextArea, TextField } from "@/components/ui/field";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/dates";
import { centsToInputValue } from "@/lib/money";
import {
  FINANCE_KIND,
  isClosedFinanceKind,
  type FinanceKind,
} from "@/lib/finance";
import {
  addFinanceActionSchema,
  changeFinanceStatusSchema,
} from "@/lib/schemas/finance";
import {
  addFinanceAction,
  changeFinanceStatus,
} from "@/server/actions/finance";

export type LogStatus = { id: string; label: string; kind: FinanceKind };
export type LogAction = {
  id: string;
  occurredOn: string;
  note: string;
  memberName: string | null;
  statusId: string | null;
  statusLabel: string | null;
};

const KEEP = "keep";

/**
 * The side sheet behind "Add action" and "Change status": one dated entry in the log, which
 * can also move the request to a status (the database applies both in one statement).
 */
export function FinanceActionSheet({
  open,
  onOpenChange,
  mode,
  requestId,
  currentStatusId,
  statuses,
  today,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "action" | "status";
  requestId: string;
  currentStatusId: string;
  statuses: LogStatus[];
  today: string;
}) {
  const router = useRouter();
  const [session, setSession] = useState(0);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setSession((n) => n + 1);
  }
  const changing = mode === "status";
  const choices = statuses.filter((s) => !changing || s.id !== currentStatusId);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={changing ? "Change status" : "Add action"}
      description={
        changing
          ? "The change is recorded in the actions log with your note."
          : "Log what was done. You can also move the request to a new status."
      }
    >
      <RecordForm
        key={session}
        formId={`finance-${mode}`}
        recordId={requestId}
        schema={
          (changing
            ? changeFinanceStatusSchema
            : addFinanceActionSchema) as typeof addFinanceActionSchema
        }
        defaultValues={{
          financeRequestId: requestId,
          note: "",
          occurredOn: today,
          statusId: null as string | null,
          approvedAmount: "",
          outcomeNote: "",
        }}
        // The form's schema turns dollars into cents; the action does the same, so hand
        // it dollars again rather than converting twice.
        onSave={(values) => {
          const input = {
            ...values,
            approvedAmount:
              values.approvedAmount === undefined ||
              values.approvedAmount === null
                ? ""
                : centsToInputValue(values.approvedAmount),
          };
          return changing
            ? changeFinanceStatus(input)
            : addFinanceAction(input);
        }}
        onSaved={() => {
          onOpenChange(false);
          router.refresh();
        }}
        onCancel={() => onOpenChange(false)}
        stickyActions
        savedMessage={changing ? "Status changed" : "Action logged"}
        submitLabel={changing ? "Change status" : "Add action"}
      >
        {(form) => {
          const chosen = statuses.find((s) => s.id === form.values.statusId);
          const closing = chosen ? isClosedFinanceKind(chosen.kind) : false;
          const money = chosen?.kind === "approved" || chosen?.kind === "paid";
          return (
            <>
              <Select
                label={changing ? "New status" : "Status"}
                required={changing}
                value={(form.values.statusId as string | null) ?? KEEP}
                onValueChange={(v) =>
                  form.setValue("statusId", v === KEEP ? null : v)
                }
                options={[
                  ...(changing
                    ? []
                    : [{ value: KEEP, label: "Keep the current status" }]),
                  ...choices.map((s) => ({ value: s.id, label: s.label })),
                ]}
                placeholder="Choose a status"
                error={form.error("statusId")}
              />
              <TextArea
                label={changing ? "Note" : "What happened"}
                required
                rows={4}
                hint={
                  closing
                    ? "Closing needs an outcome. This note is saved as the outcome of the request."
                    : undefined
                }
                {...form.field("note")}
              />
              {money && (
                <TextField
                  label="Approved amount (dollars)"
                  inputMode="decimal"
                  hint="Leave blank to keep the amount already recorded."
                  {...form.field("approvedAmount")}
                />
              )}
              <DatePicker
                label="Date"
                value={(form.values.occurredOn as string) || null}
                onValueChange={(day) => form.setValue("occurredOn", day ?? "")}
                error={form.error("occurredOn")}
              />
            </>
          );
        }}
      </RecordForm>
    </Sheet>
  );
}

/** The actions log: dated entries, newest first, with the buttons that add to it. */
export function ActionsLog({
  requestId,
  actions,
  statuses,
  currentStatusId,
  canEdit,
  today,
}: {
  requestId: string;
  actions: LogAction[];
  statuses: LogStatus[];
  currentStatusId: string;
  canEdit: boolean;
  today: string;
}) {
  const [sheet, setSheet] = useState<"action" | "status" | null>(null);
  const [shown, setShown] = useState<"action" | "status">("action");
  const kindOf = new Map(statuses.map((s) => [s.id, s.kind]));

  function open(mode: "action" | "status") {
    setShown(mode);
    setSheet(mode);
  }

  return (
    <Panel aria-labelledby="actions-log">
      <PanelHeading
        id="actions-log"
        aside={
          canEdit ? (
            <span className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => open("status")}
              >
                Change status
              </Button>
              <Button
                size="sm"
                variant="secondary"
                leadingIcon={<PlusIcon aria-hidden="true" />}
                onClick={() => open("action")}
              >
                Add action
              </Button>
            </span>
          ) : (
            `${actions.length} total`
          )
        }
      >
        Actions log
      </PanelHeading>
      {actions.length === 0 ? (
        <EmptyState title="No actions yet">
          Log each step: the invoice received, the approval, the payment sent.
        </EmptyState>
      ) : (
        <ol className="divide-y divide-line" data-testid="actions-list">
          {actions.map((a) => {
            const kind = a.statusId ? kindOf.get(a.statusId) : undefined;
            return (
              <li key={a.id} className="px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-table text-ink-muted">
                  <span className="font-semibold text-ink tabular-nums">
                    {formatDate(a.occurredOn)}
                  </span>
                  <span>{a.memberName ?? "A former member"}</span>
                  {a.statusLabel && kind && (
                    <span className="inline-flex items-center gap-1.5">
                      Moved to
                      <StatusBadge
                        size="sm"
                        kind={FINANCE_KIND[kind]}
                        label={a.statusLabel}
                      />
                    </span>
                  )}
                </div>
                <p className="mt-1 max-w-[68ch] whitespace-pre-line text-body text-ink [overflow-wrap:anywhere]">
                  {a.note}
                </p>
              </li>
            );
          })}
        </ol>
      )}
      <FinanceActionSheet
        open={sheet !== null}
        onOpenChange={(next) => !next && setSheet(null)}
        mode={shown}
        requestId={requestId}
        currentStatusId={currentStatusId}
        statuses={statuses}
        today={today}
      />
    </Panel>
  );
}
