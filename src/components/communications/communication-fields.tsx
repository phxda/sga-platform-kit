"use client";

import { ChevronDownIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { CustomFieldInput } from "@/components/custom-fields/custom-field-input";
import { CustomFieldValue } from "@/components/custom-fields/custom-field-value";
import { InlineEdit } from "@/components/initiatives/inline-edit";
import { Property } from "@/components/initiatives/initiative-fields";
import { OwnerList } from "@/components/initiatives/initiative-form";
import { PersonChip } from "@/components/ui/avatar";
import { Combobox, MemberOrCommitteePicker } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { TextArea, TextField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { COMM_KIND, type CommStatusKind } from "@/lib/communications";
import { memberNames, type MemberChoice } from "@/lib/custom-fields/engine";
import {
  isEmptyValue,
  sortDefs,
  type CustomFieldDef,
  type CustomFieldValues,
} from "@/lib/custom-fields/types";
import { formatDate, formatDateTime, timeHm, todayIso } from "@/lib/dates";
import {
  toFormValue,
  type CustomFieldFormValue,
} from "@/lib/schemas/custom-fields";
import { setCustomFieldValues } from "@/server/actions/custom-fields";
import {
  addParticipant,
  editCommunicationField,
  removeParticipant,
} from "@/server/actions/communications";
import type { CommunicationRecord } from "@/server/queries/communications";

// The communication page's fields, each editable where it sits (task 3.9). `canEdit` comes
// from canEditCommunication, which mirrors the database's rule; RLS decides regardless.

const NOT_SET = <span className="text-table text-ink-subtle">Not set</span>;

export function EditableSubject({
  id,
  subject,
  canEdit,
}: {
  id: string;
  subject: string;
  canEdit: boolean;
}) {
  return (
    <InlineEdit
      label="subject"
      canEdit={canEdit}
      initial={subject}
      className="mt-2"
      display={
        <h1 className="max-w-[40ch] font-display text-title font-extrabold tracking-[-0.015em] text-balance text-ink">
          {subject}
        </h1>
      }
      editor={({ value, set, error }) => (
        <TextField
          label="Subject and purpose"
          required
          autoFocus
          maxLength={200}
          value={value}
          onChange={(e) => set(e.target.value)}
          error={error("value")}
        />
      )}
      save={(value) => editCommunicationField({ id, field: "subject", value })}
      savedMessage="Subject saved"
    />
  );
}

export function EditableProse({
  id,
  field,
  label,
  value,
  canEdit,
  empty,
  hint,
  required = false,
}: {
  id: string;
  field: "summary" | "questionsRaised";
  label: string;
  value: string | null;
  canEdit: boolean;
  empty: string;
  hint?: string;
  required?: boolean;
}) {
  return (
    <InlineEdit
      label={label.toLowerCase()}
      canEdit={canEdit}
      initial={value ?? ""}
      display={
        value ? (
          <p className="max-w-[68ch] whitespace-pre-line text-body text-ink">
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
          rows={5}
          autoFocus
          hint={hint}
          value={v}
          onChange={(e) => set(e.target.value)}
          error={error("value")}
        />
      )}
      save={(next) => editCommunicationField({ id, field, value: next })}
      savedMessage={`${label} saved`}
    />
  );
}

/** The members who took part: chips with remove, and an inline picker to add. */
function Participants({
  communicationId,
  participantIds,
  members,
  excludeIds,
  canEdit,
}: {
  communicationId: string;
  participantIds: string[];
  members: { id: string; name: string; active: boolean }[];
  /** Members not offered (the responsible member is already on it). */
  excludeIds: string[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const assignees = members.map((m) => ({
    kind: "member" as const,
    id: m.id,
    name: m.name,
  }));
  const taken = new Set([...participantIds, ...excludeIds]);

  function run(
    action: () => Promise<{ ok: boolean; error?: { message: string } }>,
  ) {
    start(async () => {
      const result = await action();
      if (!result.ok) return setError(result.error?.message ?? "Try again.");
      setError(null);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {participantIds.length === 0 && (
        <span className="text-table text-ink-subtle">None added</span>
      )}
      {canEdit ? (
        <OwnerList
          label="Members involved"
          keys={participantIds}
          assignees={assignees}
          onRemove={(memberId) =>
            run(() => removeParticipant({ communicationId, memberId }))
          }
        />
      ) : (
        <ul aria-label="Members involved" className="flex flex-col gap-1.5">
          {participantIds.map((id) => (
            <li key={id}>
              <PersonChip
                name={
                  members.find((m) => m.id === id)?.name ?? "A former member"
                }
              />
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <MemberOrCommitteePicker
          label="Add a member"
          assignees={assignees.filter(
            (a) =>
              !taken.has(a.id) && members.find((m) => m.id === a.id)?.active,
          )}
          value={null}
          onValueChange={(memberId) => {
            if (memberId && !pending)
              run(() => addParticipant({ communicationId, memberId }));
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-table text-ink-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export type CommunicationPropertiesProps = {
  record: CommunicationRecord;
  canEdit: boolean;
  statuses: { id: string; label: string; kind: CommStatusKind }[];
  channels: { id: string; label: string; isArchived: boolean }[];
  /** Offered only when the person can edit (a long list otherwise sent for nothing). */
  contacts: { id: string; name: string; description: string }[];
  departments: { id: string; name: string }[];
  members: { id: string; name: string; active: boolean }[];
  memberChoices: MemberChoice[];
  defs: CustomFieldDef[];
};

function Block({ children }: { children: ReactNode }) {
  return <span className="block py-0.5 text-table text-ink">{children}</span>;
}

/** The properties column: every structured field, each editable in place. */
export function CommunicationProperties(p: CommunicationPropertiesProps) {
  const r = p.record;
  const status = p.statuses.find((s) => s.id === r.statusId);
  const channel = p.channels.find((c) => c.id === r.channelId);
  const responsible = p.members.find((m) => m.id === r.responsibleMemberId);
  const closed = status?.kind === "closed";
  const names = memberNames(p.memberChoices);
  const customFields: CustomFieldValues = r.customFields;
  const shownDefs = sortDefs(p.defs).filter(
    (d) => !d.isArchived || !isEmptyValue(customFields[d.key]),
  );
  const pickableStatuses = p.statuses;

  return (
    <dl className="flex flex-col" data-testid="communication-properties">
      <Property label="Status">
        <InlineEdit
          label="status"
          canEdit={p.canEdit}
          initial={{
            statusId: r.statusId,
            outcome: r.outcome ?? "",
            closureNotes: r.closureNotes ?? "",
          }}
          display={
            <span className="inline-flex flex-wrap items-center gap-1">
              {status && (
                <StatusBadge
                  kind={COMM_KIND[status.kind]}
                  label={status.label}
                />
              )}
              {p.canEdit && (
                <ChevronDownIcon
                  aria-hidden="true"
                  className="text-ink-subtle"
                />
              )}
            </span>
          }
          editor={({ value, set, error }) => {
            const kind = p.statuses.find((s) => s.id === value.statusId)?.kind;
            const closing = kind === "closed" && value.statusId !== r.statusId;
            return (
              <>
                <Select
                  label="Status"
                  value={value.statusId}
                  onValueChange={(statusId) => set({ ...value, statusId })}
                  options={pickableStatuses.map((s) => ({
                    value: s.id,
                    label: s.label,
                  }))}
                  error={error("statusId")}
                />
                {closing && (
                  <>
                    <TextField
                      label="Outcome"
                      required
                      maxLength={2000}
                      hint="What came of it, in a line."
                      value={value.outcome}
                      onChange={(e) =>
                        set({ ...value, outcome: e.target.value })
                      }
                      error={error("outcome")}
                    />
                    <TextArea
                      label="Closure notes"
                      required
                      rows={3}
                      value={value.closureNotes}
                      onChange={(e) =>
                        set({ ...value, closureNotes: e.target.value })
                      }
                      error={error("closureNotes")}
                    />
                  </>
                )}
              </>
            );
          }}
          save={(v) =>
            editCommunicationField({
              id: r.id,
              field: "status",
              statusId: v.statusId,
              outcome: v.outcome,
              closureNotes: v.closureNotes,
            })
          }
          savedMessage="Status changed"
        />
      </Property>

      <Property label="Contact">
        <InlineEdit
          label="contact"
          linked
          canEdit={p.canEdit}
          initial={r.contact.id}
          display={
            <span className="flex flex-col">
              <Link
                href={`/contacts/${r.contact.ref}`}
                onClick={(e) => e.stopPropagation()}
                className="pointer-events-auto relative text-table font-medium text-ink-link hover:underline"
              >
                {r.contact.name}
              </Link>
              {r.contact.title && (
                <span className="text-caption text-ink-muted">
                  {r.contact.title}
                </span>
              )}
            </span>
          }
          editor={({ value, set, error }) => (
            <Combobox
              label="Contact"
              options={p.contacts.map((c) => ({
                value: c.id,
                label: c.name,
                description: c.description,
              }))}
              value={value || null}
              onValueChange={(id) => set(id ?? "")}
              placeholder="Search contacts"
              hint="The department follows the contact."
              error={error("value")}
            />
          )}
          save={(value) =>
            editCommunicationField({ id: r.id, field: "contactId", value })
          }
          savedMessage="Contact changed"
        />
      </Property>

      <Property label="Department">
        <InlineEdit
          label="department"
          linked
          canEdit={p.canEdit}
          initial={r.department?.id ?? ""}
          display={
            r.department ? (
              <Link
                href={`/departments/${r.department.ref}`}
                onClick={(e) => e.stopPropagation()}
                className="pointer-events-auto relative text-table font-medium text-ink-link hover:underline"
              >
                {r.department.name}
              </Link>
            ) : (
              NOT_SET
            )
          }
          editor={({ value, set, error }) => (
            <Combobox
              label="Department"
              options={p.departments.map((d) => ({
                value: d.id,
                label: d.name,
              }))}
              value={value || null}
              onValueChange={(id) => set(id ?? "")}
              placeholder="Search departments"
              error={error("value")}
            />
          )}
          save={(value) =>
            editCommunicationField({ id: r.id, field: "departmentId", value })
          }
          savedMessage="Department changed"
        />
      </Property>

      <Property label="Channel">
        <InlineEdit
          label="channel"
          canEdit={p.canEdit}
          initial={r.channelId}
          display={<Block>{channel?.label ?? "Unknown"}</Block>}
          editor={({ value, set, error }) => (
            <Select
              label="Channel"
              value={value}
              onValueChange={set}
              options={p.channels
                .filter((c) => !c.isArchived || c.id === r.channelId)
                .map((c) => ({ value: c.id, label: c.label }))}
              error={error("value")}
            />
          )}
          save={(value) =>
            editCommunicationField({ id: r.id, field: "channelId", value })
          }
          savedMessage="Channel changed"
        />
      </Property>

      <Property label="When">
        <InlineEdit
          label="date and time"
          canEdit={p.canEdit}
          initial={{
            day: todayIso(new Date(r.occurredAt)),
            time: timeHm(r.occurredAt),
          }}
          display={
            <Block>
              <span className="tabular-nums">
                {formatDateTime(r.occurredAt)}
              </span>
            </Block>
          }
          editor={({ value, set, error }) => (
            <div className="grid gap-3 sm:grid-cols-2">
              <DatePicker
                label="Date"
                required
                value={value.day || null}
                onValueChange={(day) => set({ ...value, day: day ?? "" })}
                error={error("day")}
              />
              <TextField
                label="Time"
                type="time"
                required
                value={value.time}
                onChange={(e) => set({ ...value, time: e.target.value })}
                error={error("time")}
              />
            </div>
          )}
          save={(v) =>
            editCommunicationField({
              id: r.id,
              field: "occurredAt",
              day: v.day,
              time: v.time,
            })
          }
          savedMessage="Date changed"
        />
      </Property>

      <Property label="Responsible">
        <InlineEdit
          label="responsible member"
          canEdit={p.canEdit}
          initial={r.responsibleMemberId}
          display={
            <Block>
              <PersonChip name={responsible?.name ?? "A former member"} />
            </Block>
          }
          editor={({ value, set, error }) => (
            <Combobox
              label="Responsible member"
              options={p.members
                .filter((m) => m.active || m.id === r.responsibleMemberId)
                .map((m) => ({ value: m.id, label: m.name }))}
              value={value || null}
              onValueChange={(id) => set(id ?? "")}
              placeholder="Search members"
              error={error("value")}
            />
          )}
          save={(value) =>
            editCommunicationField({
              id: r.id,
              field: "responsibleMemberId",
              value,
            })
          }
          savedMessage="Responsible member changed"
        />
      </Property>

      <Property label="Members involved">
        <Participants
          communicationId={r.id}
          participantIds={r.participantIds}
          members={p.members}
          excludeIds={[r.responsibleMemberId]}
          canEdit={p.canEdit}
        />
      </Property>

      <Property label="Original email or notes">
        <InlineEdit
          label="link to the original"
          canEdit={p.canEdit}
          initial={r.sourceUrl ?? ""}
          display={
            r.sourceUrl ? (
              <a
                href={r.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="block break-all text-table font-medium text-ink-link hover:underline"
              >
                {r.sourceUrl}
              </a>
            ) : (
              NOT_SET
            )
          }
          editor={({ value, set, error }) => (
            <TextField
              label="Link to the original email or notes"
              type="url"
              placeholder="https://"
              value={value}
              onChange={(e) => set(e.target.value)}
              error={error("value")}
            />
          )}
          save={(value) =>
            editCommunicationField({ id: r.id, field: "sourceUrl", value })
          }
          savedMessage="Link saved"
        />
      </Property>

      <Property label="Logged">
        <Block>
          <span className="tabular-nums">{formatDate(r.createdAt)}</span>
        </Block>
      </Property>

      {closed && r.closedAt && (
        <Property label="Closed">
          <Block>
            <span className="tabular-nums">{formatDate(r.closedAt)}</span>
          </Block>
        </Property>
      )}

      {shownDefs.map((def) => (
        <Property key={def.id} label={def.label}>
          <InlineEdit<CustomFieldFormValue>
            label={def.label}
            canEdit={p.canEdit && !def.isArchived}
            initial={toFormValue(def, customFields[def.key])}
            display={
              <span className="block py-0.5 text-table text-ink">
                <CustomFieldValue
                  def={def}
                  value={customFields[def.key]}
                  members={names}
                />
              </span>
            }
            editor={({ value, set, error }) => (
              <CustomFieldInput
                def={def}
                value={value}
                onValueChange={set}
                members={p.memberChoices}
                error={error(`customFields.${def.key}`)}
              />
            )}
            save={(value) =>
              setCustomFieldValues({
                entity: "communication",
                recordId: r.id,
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

/** How the communication ended: shown once it is closed, editable like any field. */
export function ClosureBlock({
  record,
  canEdit,
}: {
  record: CommunicationRecord;
  canEdit: boolean;
}) {
  return (
    <section
      aria-labelledby="closure"
      className="rounded-panel border border-line bg-surface"
      data-testid="communication-closure"
    >
      <h2
        id="closure"
        className="border-b border-line px-4 py-3 font-display text-lead font-semibold text-ink sm:px-5"
      >
        Outcome and closure
      </h2>
      <div className="px-2 py-2 sm:px-3">
        <InlineEdit
          label="outcome and closure notes"
          canEdit={canEdit}
          initial={{
            outcome: record.outcome ?? "",
            closureNotes: record.closureNotes ?? "",
          }}
          display={
            <div className="flex flex-col gap-2">
              <p className="text-body font-semibold text-ink">
                {record.outcome}
              </p>
              <p className="max-w-[68ch] whitespace-pre-line text-body text-ink">
                {record.closureNotes}
              </p>
            </div>
          }
          editor={({ value, set, error }) => (
            <>
              <TextField
                label="Outcome"
                required
                maxLength={2000}
                value={value.outcome}
                onChange={(e) => set({ ...value, outcome: e.target.value })}
                error={error("outcome")}
              />
              <TextArea
                label="Closure notes"
                required
                rows={4}
                value={value.closureNotes}
                onChange={(e) =>
                  set({ ...value, closureNotes: e.target.value })
                }
                error={error("closureNotes")}
              />
            </>
          )}
          save={(v) =>
            editCommunicationField({
              id: record.id,
              field: "closure",
              outcome: v.outcome,
              closureNotes: v.closureNotes,
            })
          }
          savedMessage="Closure saved"
        />
      </div>
    </section>
  );
}
