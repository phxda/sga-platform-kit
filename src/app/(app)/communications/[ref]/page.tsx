import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Commitments } from "@/components/communications/commitments";
import {
  ClosureBlock,
  CommunicationProperties,
  EditableProse,
  EditableSubject,
} from "@/components/communications/communication-fields";
import { Responses } from "@/components/communications/responses";
import { DocumentsPanel } from "@/components/documents/documents-panel";
import { LinkedRecords } from "@/components/links/linked-records";
import { NextActionList } from "@/components/tasks/next-action-list";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { COMM_KIND } from "@/lib/communications";
import { formatDateTime, todayIso } from "@/lib/dates";
import { can, canEditCommunication } from "@/lib/permissions";
import {
  getCommunicationOptions,
  getCommunicationRecord,
} from "@/server/queries/communications";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { getDirectoryOptions } from "@/server/queries/directory";
import { getMaxUploadMb, listDocumentsFor } from "@/server/queries/documents";
import { getLinkedRecords } from "@/server/queries/links";
import { RECORD_TYPES } from "@/lib/record-types";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { listTasksFor } from "@/server/queries/tasks";

export const metadata: Metadata = { title: "Communication · SGA Platform" };

async function Content({ params }: { params: Promise<{ ref: string }> }) {
  await connection();
  const { ref } = await params;
  const [access, record, members] = await Promise.all([
    getMyAccess(),
    getCommunicationRecord(ref.toUpperCase()),
    getMemberDirectory(),
  ]);
  if (!record) notFound();

  const canEdit = canEditCommunication(access, {
    createdBy: record.createdBy,
    responsibleMemberId: record.responsibleMemberId,
    participantIds: record.participantIds,
  });
  const [options, defs, tasks, linked, directory, documents, maxUploadMb] =
    await Promise.all([
      getCommunicationOptions(),
      getCustomFieldDefs("communication", true),
      listTasksFor({ communicationId: record.id }),
      getLinkedRecords("communication", record.id),
      canEdit ? getDirectoryOptions() : Promise.resolve(null),
      listDocumentsFor("communication", record.id),
      getMaxUploadMb(),
    ]);

  const today = todayIso();
  const status = options.statuses.find((s) => s.id === record.statusId);
  const channel = options.channels.find((c) => c.id === record.channelId);
  const closed = status?.kind === "closed";
  const responsible =
    members.find((m) => m.id === record.responsibleMemberId)?.name ??
    "A former member";
  const activeMembers = members
    .filter((m) => m.active)
    .map((m) => ({ id: m.id, name: m.name }));
  const canLink = can(access, "log_records");
  const editableTaskIds = tasks
    .filter(
      (t) =>
        canEdit ||
        can(access, "edit_any_record") ||
        t.ownerId === access.memberId,
    )
    .map((t) => t.id);
  const openQuestion = Boolean(record.questionsRaised) && !closed;

  return (
    <article className="max-w-[90rem]">
      <nav aria-label="Breadcrumb" className="mb-3 text-table text-ink-muted">
        <Link href="/communications" className="hover:text-ink hover:underline">
          Communications
        </Link>
        <span aria-hidden="true" className="mx-2">
          /
        </span>
        <span aria-current="page">{record.ref}</span>
      </nav>

      <header className="border-b border-line pb-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <RecordRef id={record.ref} copyable />
          {status && (
            <StatusBadge kind={COMM_KIND[status.kind]} label={status.label} />
          )}
          {channel && (
            <span className="text-table text-ink-muted">{channel.label}</span>
          )}
          <span className="text-table text-ink-muted tabular-nums">
            {formatDateTime(record.occurredAt)}
          </span>
        </div>
        <EditableSubject
          id={record.id}
          subject={record.subject}
          canEdit={canEdit}
        />
        <p
          className="mt-2 max-w-[68ch] text-table text-ink-muted"
          data-testid="communication-summary-line"
        >
          {responsible} with{" "}
          <Link
            href={`/contacts/${record.contact.ref}`}
            className="text-ink-link hover:underline"
          >
            {record.contact.name}
          </Link>
          {record.department && (
            <>
              {" "}
              (
              <Link
                href={`/departments/${record.department.ref}`}
                className="text-ink-link hover:underline"
              >
                {record.department.name}
              </Link>
              )
            </>
          )}
          .
        </p>
        {openQuestion && (
          <p className="mt-2">
            <StatusBadge
              kind="attention"
              size="sm"
              label="Has questions still open"
            />
          </p>
        )}
      </header>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <section aria-labelledby="summary">
            <h2
              id="summary"
              className="mb-2 font-display text-lead font-semibold tracking-[-0.005em] text-ink"
            >
              What happened
            </h2>
            <EditableProse
              id={record.id}
              field="summary"
              label="Summary"
              required
              value={record.summary}
              canEdit={canEdit}
              empty="Say what was discussed or asked."
            />
          </section>

          <section aria-labelledby="questions">
            <h2
              id="questions"
              className="mb-2 font-display text-lead font-semibold tracking-[-0.005em] text-ink"
            >
              Questions or requests raised
            </h2>
            <EditableProse
              id={record.id}
              field="questionsRaised"
              label="Questions or requests"
              value={record.questionsRaised}
              canEdit={canEdit}
              empty="Nothing raised. Note any question or request that still needs an answer."
              hint="These show on the contact's page until the communication is closed."
            />
          </section>

          <Responses
            record={record}
            canEdit={canEdit}
            awaiting={status?.kind === "awaiting_response"}
          />

          <Commitments record={record} canEdit={canEdit} today={today} />

          <NextActionList
            tasks={tasks.filter((t) => t.status !== "cancelled")}
            today={today}
            members={activeMembers}
            defaultOwnerId={access.memberId}
            link={{ communicationId: record.id }}
            canAdd={canLink}
            editableIds={editableTaskIds}
          />

          {closed && (record.outcome || record.closureNotes) && (
            <ClosureBlock record={record} canEdit={canEdit} />
          )}
        </div>

        <aside
          aria-label="Communication details"
          className="flex min-w-0 flex-col gap-5"
        >
          <div className="rounded-panel border border-line bg-surface px-4 py-3">
            <CommunicationProperties
              record={record}
              canEdit={canEdit}
              statuses={options.statuses
                .filter((s) => !s.isArchived || s.id === record.statusId)
                .map(({ id, label, kind }) => ({ id, label, kind }))}
              channels={options.channels}
              contacts={
                canEdit
                  ? options.contacts.map((c) => ({
                      id: c.id,
                      name: c.name,
                      description: [c.title, c.departmentName]
                        .filter(Boolean)
                        .join(", "),
                    }))
                  : []
              }
              departments={(directory?.departments ?? []).map((d) => ({
                id: d.id,
                name: d.name,
              }))}
              members={options.members}
              memberChoices={members}
              defs={defs}
            />
          </div>

          <DocumentsPanel
            self={{ type: "communication", id: record.id }}
            items={documents}
            canAttach={canLink}
            canEditAny={can(access, "edit_any_record")}
            memberId={access.memberId}
            maxUploadMb={maxUploadMb}
          />
          <LinkedRecords
            self={{ type: "communication", id: record.id }}
            items={linked.filter((l) => l.type !== "document")}
            canLink={canLink}
            allowedTypes={RECORD_TYPES.filter((t) => t !== "document")}
            empty="Link the initiatives this was about, plus decisions and other communications. The link shows on both records."
          />
        </aside>
      </div>
    </article>
  );
}

export default function Page(props: { params: Promise<{ ref: string }> }) {
  return (
    <Suspense fallback={null}>
      <Content params={props.params} />
    </Suspense>
  );
}
