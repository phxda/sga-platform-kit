import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AbandonButton } from "@/components/initiatives/abandon-button";
import { buttonClass } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { OutcomeBadge, StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/dates";
import { canAbandonInitiative, canEditInitiative } from "@/lib/permissions";
import {
  getInitiativeFormOptions,
  getInitiativeRecord,
} from "@/server/queries/initiatives";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";

export const metadata: Metadata = { title: "Initiative · SGA Platform" };

// PLACEHOLDER until task 3.7 builds the real initiative page (properties, timeline,
// updates, blockers, links). 3.7 replaces this file; it can keep using AbandonButton and
// the `/initiatives/[ref]/edit` route.
async function Content({ params }: { params: Promise<{ ref: string }> }) {
  await connection();
  const { ref } = await params;
  const [access, record, members] = await Promise.all([
    getMyAccess(),
    getInitiativeRecord(ref.toUpperCase()),
    getMemberDirectory(),
  ]);
  if (!record) notFound();
  const options = await getInitiativeFormOptions(record);
  const status = options.statuses.find((s) => s.id === record.statusId);
  const outcome = options.outcomes.find((o) => o.id === record.outcomeId);
  const owners = (kind: "member" | "committee") =>
    record.owners.filter((o) => o.kind === kind).map((o) => o.id);
  const canEdit = canEditInitiative(access, {
    originatingMemberId: record.originatingMemberId,
    memberOwnerIds: owners("member"),
    committeeOwnerIds: owners("committee"),
    committeeIds: record.committeeIds,
  });
  const closed = status?.kind === "done" || status?.kind === "discontinued";
  const canAbandon =
    !closed &&
    canAbandonInitiative(access, {
      originatingMemberId: record.originatingMemberId,
    });
  const originator = members.find((m) => m.id === record.originatingMemberId);
  return (
    <>
      <Link href="/initiatives" className="text-ink-link underline">
        Initiatives
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <RecordRef id={record.ref} copyable />
        {status && <StatusBadge kind={status.kind} label={status.label} />}
      </div>
      <h1 className="mt-1 font-display text-title font-extrabold">
        {record.title}
      </h1>
      <Panel className="mt-5 flex max-w-2xl flex-col gap-3 p-4 sm:p-5">
        <p className="text-body whitespace-pre-line">{record.description}</p>
        <p className="text-table text-ink-muted">
          Originated by {originator?.name ?? "a former member"}. Target{" "}
          {formatDate(record.targetDate)}.
        </p>
        {closed && (
          <div className="flex flex-col gap-1" data-testid="initiative-outcome">
            <OutcomeBadge outcome={outcome?.label} />
            {record.outcomeExplanation && (
              <p className="text-table">{record.outcomeExplanation}</p>
            )}
          </div>
        )}
        {(canEdit || canAbandon) && (
          <div className="flex gap-2">
            {canEdit && (
              <Link
                href={`/initiatives/${record.ref}/edit`}
                className={buttonClass("secondary")}
              >
                Edit
              </Link>
            )}
            {canAbandon && (
              <AbandonButton
                initiativeId={record.id}
                initiativeRef={record.ref}
                title={record.title}
                outcomes={options.outcomes}
              />
            )}
          </div>
        )}
      </Panel>
    </>
  );
}

export default function Page(props: { params: Promise<{ ref: string }> }) {
  return (
    <Suspense fallback={null}>
      <Content params={props.params} />
    </Suspense>
  );
}
