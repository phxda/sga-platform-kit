import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExportLink } from "@/components/exports/export-link";
import { Activity, type UpdateEntry } from "@/components/initiatives/activity";
import { AbandonButton } from "@/components/initiatives/abandon-button";
import { Blockers } from "@/components/initiatives/blockers";
import {
  EditableProse,
  EditableTitle,
  InitiativeProperties,
} from "@/components/initiatives/initiative-fields";
import { LogCommunicationButton } from "@/components/communications/log-button";
import { PendingUpdateRequests } from "@/components/initiatives/pending-update-requests";
import { PostUpdate } from "@/components/initiatives/post-update";
import { RequestUpdateButton } from "@/components/initiatives/request-update-button";
import { DocumentsPanel } from "@/components/documents/documents-panel";
import { LinkedRecords } from "@/components/links/linked-records";
import { NextActionList } from "@/components/tasks/next-action-list";
import { buttonClass } from "@/components/ui/button";
import { RecordRef } from "@/components/ui/record-ref";
import { OutcomeBadge, StatusBadge } from "@/components/ui/status-badge";
import { describeChanges } from "@/lib/changelog";
import { memberNames } from "@/lib/custom-fields/engine";
import { formatDate, formatDateShort, todayIso } from "@/lib/dates";
import {
  agoText,
  daysBetween,
  isClosedKind,
  statusChoices,
} from "@/lib/initiative-page";
import {
  can,
  canAbandonInitiative,
  canEditInitiative,
  canRequestUpdate,
} from "@/lib/permissions";
import type { StatusKind } from "@/lib/status-kinds";
import { getConfigList } from "@/server/queries/config-lists";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { listCommunicationsByIds } from "@/server/queries/directory";
import {
  getInitiativeFormOptions,
  getInitiativeRecord,
  getOverdueUpdateDays,
  listBlockers,
  listInitiativeAudit,
  listProgressUpdates,
} from "@/server/queries/initiatives";
import { getMaxUploadMb, listDocumentsFor } from "@/server/queries/documents";
import { getLinkedRecords } from "@/server/queries/links";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { listTasksFor } from "@/server/queries/tasks";
import { listPendingUpdateRequests } from "@/server/queries/update-requests";

export const metadata: Metadata = { title: "Initiative · SGA Platform" };

function SectionTitle({
  id,
  children,
  aside,
}: {
  id: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2
        id={id}
        className="font-display text-lead font-semibold tracking-[-0.005em] text-ink"
      >
        {children}
      </h2>
      {aside && <span className="text-table text-ink-muted">{aside}</span>}
    </div>
  );
}

function NotesBlock({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="border-t border-line pt-4">
      <h2 id={id} className="mb-1 text-table font-semibold text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** "Maya Okafor", "Maya Okafor and Grace Liu", "A, B and C". */
function listNames(names: string[]) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

async function Content({ params }: { params: Promise<{ ref: string }> }) {
  await connection();
  const { ref } = await params;
  const [access, record, members] = await Promise.all([
    getMyAccess(),
    getInitiativeRecord(ref.toUpperCase()),
    getMemberDirectory(),
  ]);
  if (!record) notFound();

  const [
    options,
    allStatuses,
    defs,
    updates,
    blockers,
    audit,
    tasks,
    linked,
    overdueDays,
    documents,
    maxUploadMb,
    pendingRequests,
  ] = await Promise.all([
    getInitiativeFormOptions(record),
    getConfigList("initiative_statuses", true),
    getCustomFieldDefs("initiative", true),
    listProgressUpdates(record.id),
    listBlockers(record.id),
    listInitiativeAudit(record.id),
    listTasksFor({ initiativeId: record.id }),
    getLinkedRecords("initiative", record.id),
    getOverdueUpdateDays(),
    listDocumentsFor("initiative", record.id),
    getMaxUploadMb(),
    listPendingUpdateRequests(record.id),
  ]);
  const communications = await listCommunicationsByIds(
    linked.filter((l) => l.type === "communication").map((l) => l.id),
  );

  const today = todayIso();
  const owners = (kind: "member" | "committee") =>
    record.owners.filter((o) => o.kind === kind).map((o) => o.id);
  const canEdit = canEditInitiative(access, {
    originatingMemberId: record.originatingMemberId,
    memberOwnerIds: owners("member"),
    committeeOwnerIds: owners("committee"),
    committeeIds: record.committeeIds,
  });
  const mayAbandon = canAbandonInitiative(access, {
    originatingMemberId: record.originatingMemberId,
  });
  const canLink = can(access, "log_records");
  const canRequest = canRequestUpdate(access, {
    committeeIds: record.committeeIds,
  });
  const myRequestPending = pendingRequests.some(
    (r) => r.requestedBy !== null && r.requestedBy === access.memberId,
  );

  const statusList = allStatuses.map((s) => ({
    id: s.id,
    label: s.label,
    kind: s.kind as StatusKind,
  }));
  const status = statusList.find((s) => s.id === record.statusId);
  const closed = isClosedKind(status?.kind);
  const pickable = statusChoices(
    options.statuses.map(({ id, label, kind }) => ({ id, label, kind })),
    record.statusId,
    mayAbandon,
  );
  const outcome = options.outcomes.find((o) => o.id === record.outcomeId);
  const category = options.categories.find((c) => c.id === record.categoryId);
  const nameOf = (o: { kind: string; id: string }) =>
    options.assignees.find((a) => a.id === `${o.kind}:${o.id}`)?.name ??
    "a former member";
  const leads = record.owners.filter((o) => o.role === "lead").map(nameOf);
  const supporters = record.owners
    .filter((o) => o.role === "supporter")
    .map(nameOf);
  const sinceUpdate = daysBetween(record.lastUpdateAt, today);
  const updateOverdue = !closed && sinceUpdate >= overdueDays;
  const activeMembers = members
    .filter((m) => m.active)
    .map((m) => ({ id: m.id, name: m.name }));
  const latest = updates[0];

  const updateEntries: UpdateEntry[] = updates.map((u) => {
    const s = u.statusId
      ? statusList.find((x) => x.id === u.statusId)
      : undefined;
    return {
      id: u.id,
      body: u.body,
      createdAt: u.createdAt,
      authorName: u.authorName,
      status: s ? { label: s.label, kind: s.kind } : null,
    };
  });
  const changes = describeChanges(audit, {
    defs,
    members: memberNames(members),
  });
  const editableTaskIds = tasks
    .filter(
      (t) =>
        canEdit ||
        can(access, "edit_any_record") ||
        t.ownerId === access.memberId,
    )
    .map((t) => t.id);
  const linkedOf = (...types: string[]) =>
    linked.filter((l) => types.includes(l.type));
  const self = { type: "initiative" as const, id: record.id };

  return (
    <article className="max-w-[90rem]">
      <nav aria-label="Breadcrumb" className="mb-3 text-table text-ink-muted">
        <Link href="/initiatives" className="hover:text-ink hover:underline">
          Initiatives
        </Link>
        <span aria-hidden="true" className="mx-2">
          /
        </span>
        <span aria-current="page">{record.ref}</span>
      </nav>

      <header className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <RecordRef id={record.ref} copyable />
            {status && <StatusBadge kind={status.kind} label={status.label} />}
            {outcome && <OutcomeBadge outcome={outcome.label} />}
            {category && (
              <span className="text-table text-ink-muted">
                {category.label}
              </span>
            )}
          </div>
          <EditableTitle
            id={record.id}
            title={record.title}
            canEdit={canEdit}
          />
          <p
            className="mt-2 max-w-[68ch] text-table text-ink-muted"
            data-testid="initiative-summary"
          >
            {leads.length ? `Led by ${listNames(leads)}` : "No lead assigned"}
            {supporters.length ? `, supported by ${listNames(supporters)}` : ""}
            . Last update {agoText(sinceUpdate)}, target{" "}
            {formatDate(record.targetDate)}.
          </p>
          {updateOverdue && (
            <p className="mt-2">
              <StatusBadge
                kind="attention"
                size="sm"
                label={`No update for ${sinceUpdate} days`}
              />
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 lg:shrink-0 lg:pt-7">
          <ExportLink
            href={`/api/export/pdf/initiative/${record.ref}`}
            data-testid="export-pdf"
          >
            Download PDF
          </ExportLink>
          {(canEdit || canLink || canRequest || (mayAbandon && !closed)) && (
            <>
              {canLink && (
                <LogCommunicationButton
                  variant="secondary"
                  label="Log communication"
                />
              )}
              {canRequest && !myRequestPending && (
                <RequestUpdateButton
                  initiativeId={record.id}
                  initiativeRef={record.ref}
                  title={record.title}
                />
              )}
              {canEdit && (
                <Link
                  href={`/initiatives/${record.ref}/edit`}
                  className={buttonClass("secondary")}
                >
                  Edit all fields
                </Link>
              )}
              {mayAbandon && !closed && (
                <AbandonButton
                  initiativeId={record.id}
                  initiativeRef={record.ref}
                  title={record.title}
                  outcomes={options.outcomes}
                />
              )}
            </>
          )}
        </div>
      </header>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <PendingUpdateRequests
            requests={pendingRequests}
            viewerId={access.memberId}
            canEdit={canEdit}
          />
          {canEdit && (
            <PostUpdate
              initiativeId={record.id}
              statusId={record.statusId}
              statuses={pickable}
              allStatuses={statusList}
              outcomes={options.outcomes}
              members={activeMembers}
              meId={access.memberId}
            />
          )}

          <section aria-labelledby="objective">
            <SectionTitle id="objective">
              Description and objectives
            </SectionTitle>
            <EditableProse
              id={record.id}
              field="description"
              label="Description and objectives"
              required
              value={record.description}
              canEdit={canEdit}
              empty="Say what should be different when this is done."
              hint="What should be different when this is done, and how will you know it worked?"
            />
          </section>

          <section aria-labelledby="progress">
            <SectionTitle
              id="progress"
              aside={
                latest
                  ? `Updated ${formatDateShort(latest.createdAt)}${latest.authorName ? ` by ${latest.authorName}` : ""}`
                  : undefined
              }
            >
              Current progress
            </SectionTitle>
            <div data-testid="progress-summary">
              <EditableProse
                id={record.id}
                field="progressSummary"
                label="Progress summary"
                value={record.progressSummary}
                canEdit={canEdit}
                empty="No progress recorded yet. Post an update to say where things stand."
                hint="Posting an update replaces this; editing here corrects it."
              />
            </div>
          </section>

          <NextActionList
            tasks={tasks.filter((t) => t.status !== "cancelled")}
            today={today}
            members={activeMembers}
            defaultOwnerId={access.memberId}
            link={{ initiativeId: record.id }}
            canAdd={canLink}
            editableIds={editableTaskIds}
          />

          <Blockers
            initiativeId={record.id}
            blockers={blockers}
            canEdit={canEdit}
          />

          <Activity
            updates={updateEntries}
            communications={communications}
            changes={changes}
          />
        </div>

        <aside
          aria-label="Initiative details"
          className="flex min-w-0 flex-col gap-5"
        >
          <div className="rounded-panel border border-line bg-surface px-4 py-3">
            <InitiativeProperties
              id={record.id}
              canEdit={canEdit}
              canChangeOriginator={can(access, "edit_any_initiative")}
              statusId={record.statusId}
              outcomeId={record.outcomeId}
              outcomeExplanation={record.outcomeExplanation}
              categoryId={record.categoryId}
              originatingMemberId={record.originatingMemberId}
              createdAt={record.createdAt}
              startDate={record.startDate}
              targetDate={record.targetDate}
              today={today}
              owners={record.owners}
              customFields={record.customFields}
              statuses={statusList}
              statusOptions={pickable}
              outcomes={options.outcomes}
              categories={options.categories}
              assignees={options.assignees}
              members={members}
              defs={defs}
            />
          </div>

          <LinkedRecords
            id="linked-directory"
            self={self}
            title="Departments and contacts"
            addLabel="Link a department or contact"
            buttonText="Link"
            empty="Link the offices and people this initiative works with."
            allowedTypes={["department", "contact"]}
            items={linkedOf("department", "contact")}
            canLink={canLink}
          />
          <LinkedRecords
            id="linked-records"
            self={self}
            title="Communications and initiatives"
            addLabel="Link a communication or initiative"
            buttonText="Link"
            empty="Link the emails and meetings behind this, and related initiatives."
            allowedTypes={["communication", "initiative"]}
            items={linkedOf("communication", "initiative")}
            canLink={canLink}
          />
          <DocumentsPanel
            id="documents"
            self={self}
            items={documents}
            canAttach={canLink}
            canEditAny={can(access, "edit_any_record")}
            memberId={access.memberId}
            maxUploadMb={maxUploadMb}
          />
          <LinkedRecords
            id="linked-decisions"
            self={self}
            title="Decisions"
            addLabel="Link a decision"
            buttonText="Link"
            empty="Link the decisions that shaped this."
            allowedTypes={["decision"]}
            items={linkedOf("decision")}
            canLink={canLink}
          />

          <NotesBlock id="notes" title="Notes">
            <EditableProse
              id={record.id}
              field="notes"
              label="Notes"
              small
              value={record.notes}
              canEdit={canEdit}
              empty="Context that doesn't fit elsewhere: preferences, history, who to ask."
            />
          </NotesBlock>
          <NotesBlock id="lessons" title="Lessons learned">
            <EditableProse
              id={record.id}
              field="lessonsLearned"
              label="Lessons learned"
              small
              value={record.lessonsLearned}
              canEdit={canEdit}
              empty="Record what worked and what didn't, especially once the initiative closes."
            />
          </NotesBlock>
          <NotesBlock id="handoff" title="Handoff notes">
            <EditableProse
              id={record.id}
              field="handoffNotes"
              label="Handoff notes"
              small
              value={record.handoffNotes}
              canEdit={canEdit}
              empty="What should the next person know? Handoff notes go into the transition package at the end of the term."
            />
          </NotesBlock>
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
