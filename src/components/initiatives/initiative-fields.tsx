"use client";

import { ChevronDownIcon } from "@radix-ui/react-icons";
import type { ReactNode } from "react";
import { CustomFieldInput } from "@/components/custom-fields/custom-field-input";
import { CustomFieldValue } from "@/components/custom-fields/custom-field-value";
import { CommitteeChip, PersonChip } from "@/components/ui/avatar";
import {
  Combobox,
  MemberOrCommitteePicker,
  type Assignee,
} from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { TextArea, TextField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { OutcomeBadge, StatusBadge } from "@/components/ui/status-badge";
import { cx } from "@/lib/cx";
import { memberNames, type MemberChoice } from "@/lib/custom-fields/engine";
import {
  isEmptyValue,
  sortDefs,
  type CustomFieldDef,
  type CustomFieldValues,
} from "@/lib/custom-fields/types";
import { formatDate } from "@/lib/dates";
import {
  isClosedKind,
  untilText,
  type StatusChoice,
} from "@/lib/initiative-page";
import {
  toFormValue,
  type CustomFieldFormValue,
} from "@/lib/schemas/custom-fields";
import { ownerKey, type OwnerRef } from "@/lib/schemas/initiative";
import type { ProseField } from "@/lib/schemas/initiative-page";
import { setCustomFieldValues } from "@/server/actions/custom-fields";
import { editInitiativeField } from "@/server/actions/initiative-page";
import { InlineEdit } from "./inline-edit";
import { OwnerList } from "./initiative-form";

// The initiative page's fields, each editable where it sits (task 3.7). `canEdit` comes
// from canEditInitiative, which mirrors the database's rule; RLS decides regardless.

const NOT_SET = <span className="text-table text-ink-subtle">Not set</span>;

export function EditableTitle({
  id,
  title,
  canEdit,
}: {
  id: string;
  title: string;
  canEdit: boolean;
}) {
  return (
    <InlineEdit
      label="title"
      canEdit={canEdit}
      initial={title}
      className="mt-2"
      display={
        <h1 className="max-w-[34ch] font-display text-title font-semibold text-balance text-ink">
          {title}
        </h1>
      }
      editor={({ value, set, error }) => (
        <TextField
          label="Title"
          required
          autoFocus
          maxLength={200}
          value={value}
          onChange={(e) => set(e.target.value)}
          error={error("value")}
        />
      )}
      save={(value) => editInitiativeField({ id, field: "title", value })}
      savedMessage="Title saved"
    />
  );
}

/** A prose field: description, progress summary, notes, lessons learned, handoff notes. */
export function EditableProse({
  id,
  field,
  label,
  value,
  canEdit,
  empty,
  hint,
  small = false,
  required = false,
}: {
  id: string;
  field: ProseField;
  label: string;
  value: string | null;
  canEdit: boolean;
  /** What an empty field says: what belongs here. */
  empty: string;
  hint?: string;
  small?: boolean;
  required?: boolean;
}) {
  const text = small ? "text-table" : "text-body";
  return (
    <InlineEdit
      label={label.toLowerCase()}
      canEdit={canEdit}
      initial={value ?? ""}
      display={
        value ? (
          <p className={cx("max-w-[68ch] whitespace-pre-line text-ink", text)}>
            {value}
          </p>
        ) : (
          <p className="max-w-[68ch] text-table text-ink-muted">
            {empty}
            {canEdit && (
              <span className="mt-1 block font-semibold text-ink-link">
                Write {label.toLowerCase()}
              </span>
            )}
          </p>
        )
      }
      editor={({ value: v, set, error }) => (
        <TextArea
          label={label}
          required={required}
          rows={small ? 4 : 5}
          autoFocus
          hint={hint}
          value={v}
          onChange={(e) => set(e.target.value)}
          error={error("value")}
        />
      )}
      save={(next) =>
        field === "description"
          ? editInitiativeField({ id, field: "description", value: next })
          : editInitiativeField({ id, field, value: next })
      }
      savedMessage={`${label} saved`}
    />
  );
}

export function Property({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-start gap-3 py-1.5 lg:grid-cols-1 lg:gap-0.5 xl:grid-cols-[8.5rem_minmax(0,1fr)] xl:gap-3">
      <dt className="pt-1 text-table text-ink-muted">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

type Owner = OwnerRef & { role: "lead" | "supporter" };

function OwnerChips({
  owners,
  assignees,
}: {
  owners: Owner[];
  assignees: Assignee[];
}) {
  if (owners.length === 0) return NOT_SET;
  return (
    <span className="flex flex-col gap-1.5">
      {owners.map((o) => {
        const name =
          assignees.find((a) => a.id === ownerKey(o))?.name ?? "Unknown";
        return o.kind === "committee" ? (
          <CommitteeChip key={ownerKey(o)} name={name} />
        ) : (
          <PersonChip key={ownerKey(o)} name={name} />
        );
      })}
    </span>
  );
}

type OwnerValues = { lead: string; coLeads: string[]; supporters: string[] };

function OwnersEditor({
  value,
  set,
  error,
  assignees,
}: {
  value: OwnerValues;
  set: (v: OwnerValues) => void;
  error: (name?: string) => string | undefined;
  assignees: Assignee[];
}) {
  const taken = new Set([value.lead, ...value.coLeads, ...value.supporters]);
  return (
    <div className="flex flex-col gap-3">
      <MemberOrCommitteePicker
        label="Lead"
        required
        assignees={assignees.filter(
          (a) => a.id === value.lead || !taken.has(a.id),
        )}
        value={value.lead || null}
        onValueChange={(id) => set({ ...value, lead: id ?? "" })}
        error={error("lead")}
      />
      {value.coLeads.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-table font-semibold text-ink">
            Also leading
          </span>
          <OwnerList
            label="Also leading"
            keys={value.coLeads}
            assignees={assignees}
            onRemove={(key) =>
              set({
                ...value,
                coLeads: value.coLeads.filter((k) => k !== key),
              })
            }
          />
        </div>
      )}
      <MemberOrCommitteePicker
        label="Add a supporter"
        assignees={assignees.filter((a) => !taken.has(a.id))}
        value={null}
        onValueChange={(id) => {
          if (id) set({ ...value, supporters: [...value.supporters, id] });
        }}
        error={error("supporters")}
      />
      <OwnerList
        label="Supporters"
        keys={value.supporters}
        assignees={assignees}
        onRemove={(key) =>
          set({
            ...value,
            supporters: value.supporters.filter((k) => k !== key),
          })
        }
      />
    </div>
  );
}

export type PropertiesProps = {
  id: string;
  canEdit: boolean;
  canChangeOriginator: boolean;
  statusId: string;
  outcomeId: string | null;
  outcomeExplanation: string | null;
  categoryId: string;
  originatingMemberId: string;
  createdAt: string;
  startDate: string | null;
  targetDate: string;
  today: string;
  owners: Owner[];
  customFields: CustomFieldValues;
  statuses: StatusChoice[];
  /** The statuses this person may pick (statusChoices). */
  statusOptions: StatusChoice[];
  outcomes: { id: string; label: string }[];
  categories: { id: string; label: string }[];
  assignees: Assignee[];
  members: MemberChoice[];
  defs: CustomFieldDef[];
};

/** The properties column: every structured field, each editable in place. */
export function InitiativeProperties(p: PropertiesProps) {
  const status = p.statuses.find((s) => s.id === p.statusId);
  const outcome = p.outcomes.find((o) => o.id === p.outcomeId);
  const category = p.categories.find((c) => c.id === p.categoryId);
  const originator = p.members.find((m) => m.id === p.originatingMemberId);
  const leads = p.owners.filter((o) => o.role === "lead");
  const supporters = p.owners.filter((o) => o.role === "supporter");
  const keys = (list: Owner[]) => list.map(ownerKey);
  const closed = isClosedKind(status?.kind);
  const names = memberNames(p.members);
  const shownDefs = sortDefs(p.defs).filter(
    (d) => !d.isArchived || !isEmptyValue(p.customFields[d.key]),
  );

  // Lead and supporters are one set (nobody is both), so both open the same editor.
  const ownersEdit = (label: string, shown: Owner[]) => (
    <InlineEdit
      label={label}
      canEdit={p.canEdit}
      initial={{
        lead: keys(leads)[0] ?? "",
        coLeads: keys(leads).slice(1),
        supporters: keys(supporters),
      }}
      display={<OwnerChips owners={shown} assignees={p.assignees} />}
      editor={({ value, set, error }) => (
        <OwnersEditor
          value={value}
          set={set}
          error={error}
          assignees={p.assignees}
        />
      )}
      save={(v) =>
        editInitiativeField({
          id: p.id,
          field: "owners",
          lead: v.lead,
          coLeads: v.coLeads,
          supporters: v.supporters,
        })
      }
      savedMessage="Owners saved"
    />
  );

  return (
    <dl className="flex flex-col" data-testid="initiative-properties">
      <Property label="Status">
        <InlineEdit
          label="status"
          canEdit={p.canEdit && p.statusOptions.length > 1}
          block={false}
          initial={{
            statusId: p.statusId,
            outcomeId: p.outcomeId ?? "",
            outcomeExplanation: p.outcomeExplanation ?? "",
          }}
          display={
            <span className="inline-flex items-center gap-1">
              {status && (
                <StatusBadge kind={status.kind} label={status.label} />
              )}
              {p.canEdit && p.statusOptions.length > 1 && (
                <ChevronDownIcon
                  aria-hidden="true"
                  className="text-ink-subtle"
                />
              )}
            </span>
          }
          editor={({ value, set, error }) => {
            const kind = p.statuses.find((s) => s.id === value.statusId)?.kind;
            const closing = value.statusId !== p.statusId && isClosedKind(kind);
            return (
              <>
                <Select
                  label="Status"
                  value={value.statusId}
                  onValueChange={(statusId) => set({ ...value, statusId })}
                  options={p.statusOptions.map((s) => ({
                    value: s.id,
                    label: s.label,
                  }))}
                  error={error("statusId")}
                />
                {closing && (
                  <>
                    <Select
                      label="Outcome"
                      required
                      placeholder="Choose an outcome"
                      value={value.outcomeId}
                      onValueChange={(outcomeId) =>
                        set({ ...value, outcomeId })
                      }
                      options={p.outcomes.map((o) => ({
                        value: o.id,
                        label: o.label,
                      }))}
                      error={error("outcomeId")}
                    />
                    <TextArea
                      label="Outcome explanation"
                      required
                      rows={3}
                      value={value.outcomeExplanation}
                      onChange={(e) =>
                        set({ ...value, outcomeExplanation: e.target.value })
                      }
                      error={error("outcomeExplanation")}
                    />
                  </>
                )}
              </>
            );
          }}
          save={(v) =>
            editInitiativeField({
              id: p.id,
              field: "status",
              statusId: v.statusId,
              outcomeId: v.outcomeId,
              outcomeExplanation: v.outcomeExplanation,
            })
          }
          savedMessage="Status changed"
        />
      </Property>

      <Property label="Outcome">
        <InlineEdit
          label="outcome"
          canEdit={p.canEdit}
          initial={{
            outcomeId: p.outcomeId ?? "",
            outcomeExplanation: p.outcomeExplanation ?? "",
          }}
          display={
            <span
              className="flex flex-col gap-1"
              data-testid="initiative-outcome"
            >
              <OutcomeBadge outcome={outcome?.label} />
              {p.outcomeExplanation && (
                <span className="text-table whitespace-pre-line text-ink">
                  {p.outcomeExplanation}
                </span>
              )}
            </span>
          }
          editor={({ value, set, error }) => (
            <>
              <Select
                label="Outcome"
                required={closed}
                placeholder="Choose an outcome"
                value={value.outcomeId || undefined}
                onValueChange={(outcomeId) => set({ ...value, outcomeId })}
                options={p.outcomes.map((o) => ({
                  value: o.id,
                  label: o.label,
                }))}
                error={error("outcomeId")}
              />
              <TextArea
                label="Outcome explanation"
                required={closed}
                rows={3}
                hint="What was delivered, or why it stopped."
                value={value.outcomeExplanation}
                onChange={(e) =>
                  set({ ...value, outcomeExplanation: e.target.value })
                }
                error={error("outcomeExplanation")}
              />
            </>
          )}
          save={(v) =>
            editInitiativeField({
              id: p.id,
              field: "outcome",
              outcomeId: v.outcomeId,
              outcomeExplanation: v.outcomeExplanation,
            })
          }
          savedMessage="Outcome saved"
        />
      </Property>

      <Property label="Category">
        <InlineEdit
          label="category"
          canEdit={p.canEdit}
          initial={p.categoryId}
          display={
            <span className="text-table text-ink">
              {category?.label ?? "Unknown"}
            </span>
          }
          editor={({ value, set, error }) => (
            <Select
              label="Category"
              value={value}
              onValueChange={set}
              options={p.categories.map((c) => ({
                value: c.id,
                label: c.label,
              }))}
              hint="The committee area it serves, or Other."
              error={error("value")}
            />
          )}
          save={(value) =>
            editInitiativeField({ id: p.id, field: "categoryId", value })
          }
          savedMessage="Category changed"
        />
      </Property>

      <Property label={leads.length > 1 ? "Leads" : "Lead"}>
        {ownersEdit("lead", leads)}
      </Property>

      <Property label="Supporting">
        {ownersEdit("supporting members and committees", supporters)}
      </Property>

      <Property label="Originated by">
        <InlineEdit
          label="originating member"
          canEdit={p.canChangeOriginator}
          initial={p.originatingMemberId}
          display={
            <span className="block py-1 text-table text-ink">
              {originator?.name ?? "A former member"}
            </span>
          }
          editor={({ value, set, error }) => (
            <Combobox
              label="Originating member"
              options={p.members
                .filter((m) => m.active || m.id === p.originatingMemberId)
                .map((m) => ({ value: m.id, label: m.name }))}
              value={value || null}
              onValueChange={(id) => set(id ?? "")}
              placeholder="Search members"
              hint="Who started it. They can abandon it later."
              error={error("value")}
            />
          )}
          save={(value) =>
            editInitiativeField({
              id: p.id,
              field: "originatingMemberId",
              value,
            })
          }
          savedMessage="Originating member changed"
        />
      </Property>

      <Property label="Created">
        <span className="block py-1 text-table text-ink tabular-nums">
          {formatDate(p.createdAt)}
        </span>
      </Property>

      <Property label="Start date">
        <InlineEdit
          label="start date"
          canEdit={p.canEdit}
          initial={p.startDate ?? ""}
          display={
            p.startDate ? (
              <span className="text-table text-ink tabular-nums">
                {formatDate(p.startDate)}
              </span>
            ) : (
              NOT_SET
            )
          }
          editor={({ value, set, error }) => (
            <DatePicker
              label="Start date"
              value={value || null}
              onValueChange={(day) => set(day ?? "")}
              error={error("value")}
            />
          )}
          save={(value) =>
            editInitiativeField({ id: p.id, field: "startDate", value })
          }
          savedMessage="Start date saved"
        />
      </Property>

      <Property label="Target date">
        <InlineEdit
          label="target completion date"
          canEdit={p.canEdit}
          initial={p.targetDate}
          display={
            <>
              <span className="text-table text-ink tabular-nums">
                {formatDate(p.targetDate)}
              </span>
              {!closed && (
                <span className="block text-caption text-ink-muted">
                  {untilText(p.targetDate, p.today)}
                </span>
              )}
            </>
          }
          editor={({ value, set, error }) => (
            <DatePicker
              label="Target completion date"
              warnPast
              required
              value={value || null}
              onValueChange={(day) => set(day ?? "")}
              error={error("value")}
            />
          )}
          save={(value) =>
            editInitiativeField({ id: p.id, field: "targetDate", value })
          }
          savedMessage="Target date saved"
        />
      </Property>

      {shownDefs.map((def) => (
        <Property key={def.id} label={def.label}>
          <InlineEdit<CustomFieldFormValue>
            label={def.label}
            canEdit={p.canEdit && !def.isArchived}
            initial={toFormValue(def, p.customFields[def.key])}
            display={
              <span className="block py-0.5 text-table text-ink">
                <CustomFieldValue
                  def={def}
                  value={p.customFields[def.key]}
                  members={names}
                />
              </span>
            }
            editor={({ value, set, error }) => (
              <CustomFieldInput
                def={def}
                value={value}
                onValueChange={set}
                members={p.members}
                error={error(`customFields.${def.key}`)}
              />
            )}
            save={(value) =>
              setCustomFieldValues({
                entity: "initiative",
                recordId: p.id,
                values: { [def.key]: value },
              })
            }
            savedMessage={`${def.label} saved`}
          />
        </Property>
      ))}
    </dl>
  );
}
