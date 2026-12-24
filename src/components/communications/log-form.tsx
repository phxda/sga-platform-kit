"use client";

import { Cross2Icon, Link2Icon, PlusIcon } from "@radix-ui/react-icons";
import { useEffect, useMemo, useState } from "react";
import { AutofillUpload } from "./autofill-upload";
import { OutreachPanelLoader } from "./outreach-panel";
import { RelatedSuggestionsLoader } from "./related-suggestions";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { RecordForm } from "@/components/forms/record-form";
import { OwnerList } from "@/components/initiatives/initiative-form";
import { RecordPicker } from "@/components/links/record-picker";
import { Button } from "@/components/ui/button";
import { Combobox, MemberOrCommitteePicker } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog } from "@/components/ui/dialog";
import { TextArea, TextField } from "@/components/ui/field";
import { RecordRef } from "@/components/ui/record-ref";
import { Select } from "@/components/ui/select";
import { formatDateWeekday, formatTimeHm, timeHm, todayIso } from "@/lib/dates";
import {
  toFormValues,
  type CustomFieldFormValue,
} from "@/lib/schemas/custom-fields";
import {
  communicationSchema,
  type CommStatusOption,
} from "@/lib/schemas/communication";
import { asFormValues } from "@/lib/schemas/directory";
import type { RecordType } from "@/lib/record-types";
import { RECORD_TYPE_LABELS } from "@/lib/record-types";
import {
  logCommunication,
  type LogFormData,
} from "@/server/actions/communications";

type CommitmentRow = {
  party: "sga" | "external";
  description: string;
  dueDate: string;
};

type LinkRow = {
  type: RecordType;
  id: string;
  ref: string | null;
  title: string;
};

type FormValues = {
  contactId: string;
  channelId: string;
  subject: string;
  summary: string;
  statusId: string;
  occurredOn: string;
  occurredTime: string;
  responsibleMemberId: string;
  participants: string[];
  questionsRaised: string;
  sourceUrl: string;
  commitments: CommitmentRow[];
  nextAction: string;
  followUpDate: string;
  links: LinkRow[];
  outcome: string;
  closureNotes: string;
  customFields: Record<string, CustomFieldFormValue>;
};

export type LoggedCommunication = {
  id: string;
  ref: string;
  taskId: string | null;
};

const DETAIL_FIELDS = [
  "participants",
  "questionsRaised",
  "commitments",
  "nextAction",
  "followUpDate",
  "sourceUrl",
] as const;

/** Segmented radio buttons for the channel: one tap, defaulting to Email. */
function ChannelField({
  channels,
  value,
  onChange,
  error,
}: {
  channels: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  error?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-table font-semibold text-ink">
        Channel <span className="font-normal text-ink-muted">(required)</span>
      </legend>
      <div
        className="grid rounded-control border border-line-strong bg-surface p-0.5"
        style={{
          gridTemplateColumns: `repeat(${Math.min(channels.length, 4)}, minmax(0, 1fr))`,
        }}
      >
        {channels.map((channel) => (
          <label
            key={channel.id}
            className="relative flex h-8 cursor-pointer items-center justify-center rounded-[3px] px-1 text-table font-medium text-ink-muted has-checked:bg-brand has-checked:text-on-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-focus hover:text-ink has-checked:hover:text-on-brand"
          >
            <input
              type="radio"
              name="channel"
              value={channel.id}
              checked={value === channel.id}
              onChange={() => onChange(channel.id)}
              className="sr-only"
            />
            {channel.label}
          </label>
        ))}
      </div>
      {error && <p className="text-caption text-ink-danger">{error}</p>}
    </fieldset>
  );
}

const PARTY_OPTIONS = [
  { value: "external", label: "They committed" },
  { value: "sga", label: "SGA committed" },
];

/** Commitments by either party: a row each (who, what, by when). */
function CommitmentRows({
  rows,
  onChange,
  error,
}: {
  rows: CommitmentRow[];
  onChange: (rows: CommitmentRow[]) => void;
  error: (path: string) => string | undefined;
}) {
  function patch(index: number, change: Partial<CommitmentRow>) {
    onChange(rows.map((r, i) => (i === index ? { ...r, ...change } : r)));
  }
  return (
    <div className="flex flex-col gap-3">
      <span className="text-table font-semibold text-ink">
        Commitments by either party
      </span>
      {rows.map((row, index) => (
        <div
          key={index}
          role="group"
          aria-label={`Commitment ${index + 1}`}
          className="flex flex-col gap-3 rounded-control border border-line bg-surface-sunken p-3"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Who committed"
              value={row.party}
              onValueChange={(party) =>
                patch(index, { party: party as CommitmentRow["party"] })
              }
              options={PARTY_OPTIONS}
            />
            <DatePicker
              label="Due date"
              warnPast
              value={row.dueDate || null}
              onValueChange={(day) => patch(index, { dueDate: day ?? "" })}
              error={error(`commitments.${index}.dueDate`)}
            />
          </div>
          <TextField
            label="What was promised"
            value={row.description}
            maxLength={2000}
            onChange={(e) => patch(index, { description: e.target.value })}
            error={error(`commitments.${index}.description`)}
          />
          <Button
            size="sm"
            variant="quiet"
            className="self-start"
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
            aria-label={`Remove commitment ${index + 1}`}
          >
            Remove
          </Button>
        </div>
      ))}
      <Button
        size="sm"
        variant="secondary"
        className="self-start"
        leadingIcon={<PlusIcon aria-hidden="true" />}
        onClick={() =>
          onChange([
            ...rows,
            { party: "external", description: "", dueDate: "" },
          ])
        }
      >
        Add a commitment
      </Button>
    </div>
  );
}

/**
 * The quick log (design brief: thirty seconds or less). Five fields up front (contact,
 * channel, subject, what happened, status); date, time and who logged it default to now and
 * you; everything else sits behind "Add details". Used in the side sheet and on its own
 * page; `prelink` fills in the record the form was opened over.
 */
export function CommunicationLogForm({
  data,
  onLogged,
  onCancel,
  variant = "communication",
}: {
  data: LogFormData;
  onLogged: (logged: LoggedCommunication) => void;
  onCancel?: () => void;
  /** "meeting": Record meeting outcome, the same form with the Meeting channel preselected. */
  variant?: "communication" | "meeting";
}) {
  const { options, defs, meId, prelink } = data;
  const channels = options.channels.filter((c) => !c.isArchived);
  const statuses = options.statuses.filter((s) => !s.isArchived);
  const members = options.members.filter((m) => m.active);
  const kinds: CommStatusOption[] = options.statuses.map((s) => ({
    id: s.id,
    kind: s.kind,
  }));
  const schema = useMemo(
    () =>
      asFormValues<FormValues>(communicationSchema({ defs, statuses: kinds })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [defs, options.statuses],
  );

  const defaults: FormValues = {
    contactId: prelink.contactId ?? "",
    channelId:
      (
        (variant === "meeting" && channels.find((c) => c.kind === "meeting")) ||
        channels.find((c) => c.isDefault) ||
        channels[0]
      )?.id ?? "",
    subject: "",
    summary: "",
    statusId: (statuses.find((s) => s.isDefault) ?? statuses[0])?.id ?? "",
    occurredOn: "",
    occurredTime: "",
    responsibleMemberId: "",
    participants: [],
    questionsRaised: "",
    sourceUrl: "",
    commitments: [],
    nextAction: "",
    followUpDate: "",
    links: prelink.links,
    outcome: "",
    closureNotes: "",
    customFields: toFormValues(defs),
  };

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [changingWhen, setChangingWhen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [now] = useState(() => timeHm());

  // The sheet loads this form after it opens, so move focus to the first field.
  useEffect(() => {
    document
      .getElementById(prelink.contactId ? "comm-subject" : "comm-contact")
      ?.focus();
  }, [prelink.contactId]);

  const contactOptions = useMemo(
    () =>
      options.contacts.map((c) => ({
        value: c.id,
        label: c.name,
        description: [c.title, c.departmentName].filter(Boolean).join(", "),
      })),
    [options.contacts],
  );
  const nameOf = (id: string) =>
    members.find((m) => m.id === id)?.name ??
    options.members.find((m) => m.id === id)?.name ??
    "a former member";

  return (
    <RecordForm
      formId={variant === "meeting" ? "meeting-outcome" : "communication"}
      schema={schema}
      defaultValues={defaults}
      onSave={(values) => logCommunication(values)}
      onSaved={(saved) => onLogged(saved)}
      onCancel={onCancel}
      stickyActions
      savedMessage={(saved) => `Logged ${saved.ref}`}
      submitLabel={
        variant === "meeting" ? "Record meeting outcome" : "Log communication"
      }
    >
      {(form) => {
        const v = form.values;
        const contact = options.contacts.find((c) => c.id === v.contactId);
        const status = options.statuses.find((s) => s.id === v.statusId);
        // Before you reach out: the chosen contact, else a department the form is linked to.
        const department = v.contactId
          ? null
          : v.links.find((l) => l.type === "department");
        const closing = status?.kind === "closed";
        const detailError =
          DETAIL_FIELDS.some((name) => form.error(name)) ||
          v.commitments.some((_, i) =>
            [`commitments.${i}.description`, `commitments.${i}.dueDate`].some(
              (path) => form.error(path),
            ),
          ) ||
          defs.some(
            (d) => !d.isArchived && form.error(`customFields.${d.key}`),
          );
        const showDetails = detailsOpen || detailError;
        const who =
          !v.responsibleMemberId || v.responsibleMemberId === meId
            ? "you"
            : nameOf(v.responsibleMemberId);
        const when = v.occurredOn
          ? `${formatDateWeekday(v.occurredOn)}${v.occurredTime ? ` at ${formatTimeHm(v.occurredTime)}` : ""}`
          : `today at ${formatTimeHm(now)}`;
        const taken = new Set([
          v.responsibleMemberId || meId || "",
          ...v.participants,
        ]);
        return (
          <>
            <p className="-mt-1 text-table text-ink-muted">
              Logged by {who}, {when}.{" "}
              {!changingWhen && (
                <button
                  type="button"
                  onClick={() => {
                    setChangingWhen(true);
                    if (!v.occurredOn) form.setValue("occurredOn", todayIso());
                    if (!v.occurredTime) form.setValue("occurredTime", now);
                  }}
                  className="font-medium text-ink-link hover:underline"
                >
                  Change
                </button>
              )}
            </p>
            {changingWhen && (
              <div className="flex flex-col gap-3 rounded-control border border-line bg-surface-sunken p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <DatePicker
                    label="Date"
                    value={v.occurredOn || null}
                    onValueChange={(day) =>
                      form.setValue("occurredOn", day ?? "")
                    }
                    error={form.error("occurredOn")}
                  />
                  <TextField
                    label="Time"
                    type="time"
                    value={v.occurredTime}
                    onChange={(e) =>
                      form.setValue("occurredTime", e.target.value)
                    }
                    error={form.error("occurredTime")}
                  />
                </div>
                <Combobox
                  label="Responsible member"
                  options={members.map((m) => ({ value: m.id, label: m.name }))}
                  value={v.responsibleMemberId || meId}
                  onValueChange={(id) =>
                    form.setValue("responsibleMemberId", id ?? "")
                  }
                  placeholder="Search members"
                  hint="Who did the talking. The follow-up task goes to them."
                  error={form.error("responsibleMemberId")}
                />
                <Button
                  size="sm"
                  variant="quiet"
                  className="self-start"
                  onClick={() => {
                    form.setValue("occurredOn", "");
                    form.setValue("occurredTime", "");
                    form.setValue("responsibleMemberId", "");
                    setChangingWhen(false);
                  }}
                >
                  Use now and me
                </Button>
              </div>
            )}

            {data.autofill && (
              <AutofillUpload
                onSuggestion={(s) => {
                  // Only what the file showed; blanks leave the form alone.
                  if (s.contactId) form.setValue("contactId", s.contactId);
                  if (s.channelId) form.setValue("channelId", s.channelId);
                  if (s.subject) form.setValue("subject", s.subject);
                  if (s.summary) form.setValue("summary", s.summary);
                  if (s.occurredOn) {
                    form.setValue("occurredOn", s.occurredOn);
                    form.setValue("occurredTime", s.occurredTime || now);
                    setChangingWhen(true);
                  }
                }}
              />
            )}
            <Combobox
              id="comm-contact"
              label={
                variant === "meeting"
                  ? "Who did you meet with?"
                  : "Who did you contact?"
              }
              required
              options={contactOptions}
              value={v.contactId || null}
              onValueChange={(id) => form.setValue("contactId", id ?? "")}
              placeholder="Search contacts by name"
              hint={
                contact
                  ? contact.departmentName
                    ? `Department filled in from the contact: ${contact.departmentName}`
                    : "This contact has no department on file."
                  : undefined
              }
              error={form.error("contactId")}
            />
            {contact ? (
              <OutreachPanelLoader
                contactId={contact.id}
                openHref={`/contacts/${contact.ref}`}
              />
            ) : department ? (
              <OutreachPanelLoader
                departmentId={department.id}
                openHref={
                  department.ref ? `/departments/${department.ref}` : undefined
                }
              />
            ) : null}
            <ChannelField
              channels={channels}
              value={v.channelId}
              onChange={(id) => form.setValue("channelId", id)}
              error={form.error("channelId")}
            />
            <TextField
              id="comm-subject"
              label="Subject and purpose"
              required
              maxLength={200}
              {...form.field("subject")}
            />
            <TextArea
              label="What happened"
              required
              rows={3}
              {...form.field("summary")}
            />
            <RelatedSuggestionsLoader
              subject={v.subject}
              summary={v.summary}
              contactId={v.contactId || undefined}
              departmentId={department?.id}
              linkedKeys={new Set(v.links.map((l) => `${l.type}:${l.id}`))}
              onLink={(link) => {
                if (
                  !v.links.some((l) => l.type === link.type && l.id === link.id)
                )
                  form.setValue("links", [...v.links, link]);
              }}
            />
            <Select
              label="Status"
              required
              value={v.statusId}
              onValueChange={(id) => form.setValue("statusId", id)}
              options={statuses.map((s) => ({ value: s.id, label: s.label }))}
              error={form.error("statusId")}
            />
            {closing && (
              <>
                <TextField
                  label="Outcome"
                  required
                  maxLength={2000}
                  hint="What came of it, in a line."
                  {...form.field("outcome")}
                />
                <TextArea
                  label="Closure notes"
                  required
                  rows={3}
                  hint="Why this is finished and what, if anything, is left."
                  {...form.field("closureNotes")}
                />
              </>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="text-table font-semibold text-ink">
                Linked to
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {v.links.map((link) => (
                  <span
                    key={`${link.type}:${link.id}`}
                    className="inline-flex max-w-full items-center gap-2 rounded-control border border-line bg-surface-sunken py-1 pr-1 pl-2.5 text-table"
                  >
                    {link.ref ? (
                      <RecordRef id={link.ref} />
                    ) : (
                      <span className="text-caption text-ink-muted">
                        {RECORD_TYPE_LABELS[link.type]}
                      </span>
                    )}
                    <span className="truncate text-ink">{link.title}</span>
                    <button
                      type="button"
                      aria-label={`Unlink ${link.ref ?? link.title}`}
                      onClick={() =>
                        form.setValue(
                          "links",
                          v.links.filter(
                            (l) => !(l.type === link.type && l.id === link.id),
                          ),
                        )
                      }
                      className="inline-flex size-6 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-surface-hover hover:text-ink"
                    >
                      <Cross2Icon aria-hidden="true" />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => setLinkOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-table font-medium text-ink-link hover:bg-surface-hover"
                >
                  <Link2Icon aria-hidden="true" />
                  Link a record
                </button>
              </div>
              <Dialog
                open={linkOpen}
                onOpenChange={setLinkOpen}
                title="Link a record"
                description="Find a record by type and title, or paste its ID."
                footer={
                  <Button
                    variant="secondary"
                    onClick={() => setLinkOpen(false)}
                  >
                    Cancel
                  </Button>
                }
              >
                <RecordPicker
                  excluded={new Set(v.links.map((l) => `${l.type}:${l.id}`))}
                  onPick={(record) => {
                    form.setValue("links", [
                      ...v.links,
                      {
                        type: record.type,
                        id: record.id,
                        ref: record.ref,
                        title: record.title,
                      },
                    ]);
                    setLinkOpen(false);
                  }}
                />
              </Dialog>
            </div>

            <div className="border-t border-line pt-3">
              <button
                type="button"
                aria-expanded={showDetails}
                aria-controls="communication-details"
                onClick={() => setDetailsOpen(!showDetails)}
                className="text-table font-semibold text-ink-link underline"
              >
                {showDetails ? "Hide details" : "Add details"}
              </button>
              {!showDetails && (
                <span className="ml-2 text-table text-ink-muted">
                  members, commitments, follow-up, original email
                </span>
              )}
            </div>
            <div
              id="communication-details"
              hidden={!showDetails}
              className="flex flex-col gap-4"
            >
              <div className="flex flex-col gap-2">
                <MemberOrCommitteePicker
                  label="Members involved"
                  assignees={members
                    .filter((m) => !taken.has(m.id))
                    .map((m) => ({
                      kind: "member" as const,
                      id: m.id,
                      name: m.name,
                    }))}
                  value={null}
                  onValueChange={(id) => {
                    if (id)
                      form.setValue("participants", [...v.participants, id]);
                  }}
                  hint="Other SGA members who took part. They can edit this record."
                  error={form.error("participants")}
                />
                <OwnerList
                  label="Members involved"
                  keys={v.participants}
                  assignees={members.map((m) => ({
                    kind: "member" as const,
                    id: m.id,
                    name: m.name,
                  }))}
                  onRemove={(key) =>
                    form.setValue(
                      "participants",
                      v.participants.filter((k) => k !== key),
                    )
                  }
                />
              </div>
              <TextArea
                label="Questions or requests raised"
                rows={3}
                hint="Anything they asked of SGA, or SGA asked of them, that still needs an answer."
                {...form.field("questionsRaised")}
              />
              <CommitmentRows
                rows={v.commitments}
                onChange={(rows) => form.setValue("commitments", rows)}
                error={form.error}
              />
              <TextField
                label="Next action"
                maxLength={200}
                hint="Leave blank to title the follow-up from the subject."
                {...form.field("nextAction")}
              />
              <DatePicker
                label="Follow-up deadline"
                warnPast
                value={v.followUpDate || null}
                onValueChange={(day) =>
                  form.setValue("followUpDate", day ?? "")
                }
                hint="Creates a follow-up task for the responsible member."
                error={form.error("followUpDate")}
              />
              <TextField
                label="Link to the original email or notes"
                type="url"
                placeholder="https://"
                {...form.field("sourceUrl")}
              />
              <CustomFieldInputs
                defs={defs}
                form={form}
                members={options.members}
              />
            </div>
          </>
        );
      }}
    </RecordForm>
  );
}
