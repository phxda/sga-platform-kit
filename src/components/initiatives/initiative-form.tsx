"use client";

import { Cross2Icon } from "@radix-ui/react-icons";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { RecordForm } from "@/components/forms/record-form";
import { CommitteeChip, PersonChip } from "@/components/ui/avatar";
import {
  Combobox,
  MemberOrCommitteePicker,
  type Assignee,
} from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { TextArea, TextField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import type { MemberChoice } from "@/lib/custom-fields/engine";
import {
  activeDefs,
  type CustomFieldDef,
  type CustomFieldValues,
} from "@/lib/custom-fields/types";
import {
  toFormValues,
  type CustomFieldFormValue,
} from "@/lib/schemas/custom-fields";
import { asFormValues } from "@/lib/schemas/directory";
import { initiativeSchema, ownerKey } from "@/lib/schemas/initiative";
import type { StatusKind } from "@/lib/status-kinds";
import {
  createInitiative,
  updateInitiative,
} from "@/server/actions/initiatives";

type FormValues = {
  title: string;
  description: string;
  originatingMemberId: string;
  lead: string;
  coLeads: string[];
  supporters: string[];
  targetDate: string;
  startDate: string;
  statusId: string;
  categoryId: string;
  notes: string;
  outcomeId: string;
  outcomeExplanation: string;
  customFields: Record<string, CustomFieldFormValue>;
};

export type InitiativeFormOptions = {
  statuses: {
    id: string;
    label: string;
    kind: StatusKind;
    isDefault: boolean;
  }[];
  outcomes: { id: string; label: string }[];
  categories: { id: string; label: string }[];
  assignees: Assignee[];
};

export type InitiativeFormRecord = {
  id: string;
  ref: string;
  title: string;
  description: string;
  originatingMemberId: string;
  categoryId: string;
  statusId: string;
  startDate: string | null;
  targetDate: string;
  notes: string | null;
  outcomeId: string | null;
  outcomeExplanation: string | null;
  customFields: CustomFieldValues;
  owners: { kind: "member" | "committee"; id: string; role: string }[];
};

const DETAIL_FIELDS = ["supporters", "startDate", "notes"] as const;

/** Chips for the people and committees chosen, each removable. */
export function OwnerList({
  label,
  keys,
  assignees,
  onRemove,
}: {
  label: string;
  keys: string[];
  assignees: Assignee[];
  onRemove: (key: string) => void;
}) {
  if (keys.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {keys.map((key) => {
        const assignee = assignees.find((a) => a.id === key);
        const name = assignee?.name ?? "Unknown";
        return (
          <li
            key={key}
            className="inline-flex items-center gap-1 rounded-control border border-line bg-surface-sunken py-0.5 pr-1 pl-1.5"
          >
            {assignee?.kind === "committee" ? (
              <CommitteeChip name={name} />
            ) : (
              <PersonChip name={name} />
            )}
            <button
              type="button"
              aria-label={`Remove ${name}`}
              onClick={() => onRemove(key)}
              className="inline-flex size-6 items-center justify-center rounded-control text-ink-muted hover:bg-surface-hover hover:text-ink"
            >
              <Cross2Icon aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Create and edit form for an initiative. Required fields come first; the rest sit behind
 * "Add details". SMART guidance is helper text, not extra required fields. Completing asks
 * for the outcome and explanation (the outcome rule); abandoning is its own action (D7).
 */
export function InitiativeForm({
  mode,
  options,
  defs,
  members,
  meId,
  canChangeOriginator,
  record,
  onSaved,
  onCancel,
  stickyActions = false,
}: {
  mode: "create" | "update";
  options: InitiativeFormOptions;
  defs: CustomFieldDef[];
  members: MemberChoice[];
  meId: string;
  /** Leadership may record an initiative for another member (RLS and SG009 enforce). */
  canChangeOriginator: boolean;
  record?: InitiativeFormRecord;
  /** Replaces opening the initiative's page after a save (the +New sheet). */
  onSaved?: (saved: { id: string; ref: string }) => void;
  onCancel?: () => void;
  /** Keeps the buttons at the bottom of a sheet. */
  stickyActions?: boolean;
}) {
  const router = useRouter();
  const statuses = options.statuses;
  const schema = useMemo(
    () =>
      asFormValues<FormValues>(
        initiativeSchema({
          mode,
          defs,
          initial: record?.customFields,
          statuses: statuses.map((s) => ({ id: s.id, kind: s.kind })),
          currentStatusId: record?.statusId ?? null,
        }),
      ),
    [mode, defs, record?.customFields, record?.statusId, statuses],
  );

  const ownerKeys = (role: string) =>
    (record?.owners ?? [])
      .filter((o) => o.role === role)
      .map((o) => ownerKey(o));
  const [lead, ...otherLeads] = ownerKeys("lead");
  const defaultStatus =
    statuses.find((s) => s.isDefault) ??
    statuses.find((s) => s.kind !== "done" && s.kind !== "discontinued");

  const defaults: FormValues = {
    title: record?.title ?? "",
    description: record?.description ?? "",
    originatingMemberId: record?.originatingMemberId ?? meId,
    lead: lead ?? (record ? "" : ownerKey({ kind: "member", id: meId })),
    coLeads: otherLeads,
    supporters: ownerKeys("supporter"),
    targetDate: record?.targetDate ?? "",
    startDate: record?.startDate ?? "",
    statusId: record?.statusId ?? defaultStatus?.id ?? "",
    categoryId: record?.categoryId ?? "",
    notes: record?.notes ?? "",
    outcomeId: record?.outcomeId ?? "",
    outcomeExplanation: record?.outcomeExplanation ?? "",
    customFields: toFormValues(defs, record?.customFields),
  };

  const hasRequiredCustom = activeDefs(defs).some((d) => d.required);
  const [detailsOpen, setDetailsOpen] = useState(
    mode === "update" || hasRequiredCustom,
  );

  const currentKind = statuses.find((s) => s.id === record?.statusId)?.kind;
  const abandoned = currentKind === "discontinued";
  const statusChoices = statuses.filter((s) =>
    mode === "create"
      ? s.kind !== "done" && s.kind !== "discontinued"
      : s.kind !== "discontinued" || s.id === record?.statusId,
  );
  const originatorName = (id: string) =>
    members.find((m) => m.id === id)?.name ?? "Unknown member";

  return (
    <RecordForm
      formId="initiative"
      recordId={record?.id}
      schema={schema}
      defaultValues={defaults}
      onSave={(values) =>
        record ? updateInitiative(record.id, values) : createInitiative(values)
      }
      onSaved={(saved) =>
        onSaved ? onSaved(saved) : router.push(`/initiatives/${saved.ref}`)
      }
      onCancel={onCancel}
      stickyActions={stickyActions}
      savedMessage={(saved) =>
        record ? "Initiative saved" : `Created ${saved.ref}`
      }
      submitLabel={record ? "Save initiative" : "Create initiative"}
    >
      {(form) => {
        const v = form.values;
        const kind = statuses.find((s) => s.id === v.statusId)?.kind;
        const taken = new Set([v.lead, ...v.coLeads, ...v.supporters]);
        const detailError =
          DETAIL_FIELDS.some((name) => form.error(name)) ||
          activeDefs(defs).some((d) => form.error(`customFields.${d.key}`));
        const showDetails = detailsOpen || detailError;
        return (
          <>
            <TextField
              label="Title"
              required
              autoFocus
              hint="Specific: name the change you want, not just the topic."
              {...form.field("title")}
            />
            <TextArea
              label="Description and objectives"
              required
              rows={4}
              hint="What should be different when this is done, and how will you know it worked? Keep the scope realistic for the target date."
              {...form.field("description")}
            />
            {canChangeOriginator ? (
              <Combobox
                label="Originating member"
                required
                options={members
                  .filter(
                    (m) => m.active || m.id === record?.originatingMemberId,
                  )
                  .map((m) => ({ value: m.id, label: m.name }))}
                value={v.originatingMemberId || null}
                onValueChange={(id) =>
                  form.setValue("originatingMemberId", id ?? "")
                }
                placeholder="Search members"
                hint="Who started it. They can abandon it later."
                error={form.error("originatingMemberId")}
              />
            ) : (
              <TextField
                label="Originating member"
                required
                readOnly
                value={originatorName(v.originatingMemberId)}
                hint={
                  mode === "create"
                    ? "That's you. Only SGA leadership can record an initiative for someone else."
                    : "Only SGA leadership can change who started an initiative."
                }
              />
            )}
            <MemberOrCommitteePicker
              label="Lead"
              required
              assignees={options.assignees.filter(
                (a) => a.id === v.lead || !taken.has(a.id),
              )}
              value={v.lead || null}
              onValueChange={(id) => form.setValue("lead", id ?? "")}
              hint="The member or committee accountable for it."
              error={form.error("lead")}
            />
            <DatePicker
              label="Target completion date"
              warnPast
              required
              value={v.targetDate || null}
              onValueChange={(day) => form.setValue("targetDate", day ?? "")}
              hint="A date, not a season. Type 12/15/2026 or open the calendar."
              error={form.error("targetDate")}
            />
            <Select
              label="Status"
              required
              value={v.statusId}
              onValueChange={(id) => form.setValue("statusId", id)}
              options={statusChoices.map((s) => ({
                value: s.id,
                label: s.label,
              }))}
              disabled={abandoned}
              hint={
                abandoned
                  ? "Abandoned initiatives keep their status."
                  : undefined
              }
              error={form.error("statusId")}
            />
            {kind === "done" && (
              <>
                <Select
                  label="Outcome"
                  required
                  placeholder="Choose an outcome"
                  value={v.outcomeId}
                  onValueChange={(id) => form.setValue("outcomeId", id)}
                  options={options.outcomes.map((o) => ({
                    value: o.id,
                    label: o.label,
                  }))}
                  error={form.error("outcomeId")}
                />
                <TextArea
                  label="Outcome explanation"
                  required
                  rows={3}
                  hint="What was delivered, and how did it go?"
                  {...form.field("outcomeExplanation")}
                />
              </>
            )}
            <Select
              label="Category"
              required
              placeholder="Choose a category"
              value={v.categoryId}
              onValueChange={(id) => form.setValue("categoryId", id)}
              options={options.categories.map((c) => ({
                value: c.id,
                label: c.label,
              }))}
              hint="The committee area it serves, or Other."
              error={form.error("categoryId")}
            />

            <div className="border-t border-line pt-3">
              <button
                type="button"
                aria-expanded={showDetails}
                aria-controls="initiative-details"
                onClick={() => setDetailsOpen(!showDetails)}
                className="text-table font-semibold text-ink-link underline"
              >
                {showDetails ? "Hide details" : "Add details"}
              </button>
            </div>
            <div
              id="initiative-details"
              hidden={!showDetails}
              className="flex flex-col gap-4"
            >
              {v.coLeads.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-table font-semibold text-ink">
                    Also leading
                  </span>
                  <OwnerList
                    label="Also leading"
                    keys={v.coLeads}
                    assignees={options.assignees}
                    onRemove={(key) =>
                      form.setValue(
                        "coLeads",
                        v.coLeads.filter((k) => k !== key),
                      )
                    }
                  />
                </div>
              )}
              <div className="flex flex-col gap-2">
                <MemberOrCommitteePicker
                  label="Supporting members and committees"
                  assignees={options.assignees.filter((a) => !taken.has(a.id))}
                  value={null}
                  onValueChange={(id) => {
                    if (id) form.setValue("supporters", [...v.supporters, id]);
                  }}
                  hint="Who else is helping."
                  error={form.error("supporters")}
                />
                <OwnerList
                  label="Supporters"
                  keys={v.supporters}
                  assignees={options.assignees}
                  onRemove={(key) =>
                    form.setValue(
                      "supporters",
                      v.supporters.filter((k) => k !== key),
                    )
                  }
                />
              </div>
              <DatePicker
                label="Start date"
                value={v.startDate || null}
                onValueChange={(day) => form.setValue("startDate", day ?? "")}
                error={form.error("startDate")}
              />
              <TextArea label="Notes" rows={3} {...form.field("notes")} />
              <CustomFieldInputs defs={defs} form={form} members={members} />
            </div>
          </>
        );
      }}
    </RecordForm>
  );
}
