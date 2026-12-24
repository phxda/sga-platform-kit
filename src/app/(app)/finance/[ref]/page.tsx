import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionsLog } from "@/components/finance/actions-log";
import {
  ArchiveButton,
  FinanceDocuments,
  FinanceLinks,
} from "@/components/finance/request-panels";
import {
  EditableProse,
  EditableTitle,
  RequestProperties,
} from "@/components/finance/request-fields";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate, formatDateTime, todayIso } from "@/lib/dates";
import { describeFinanceChanges, FINANCE_KIND } from "@/lib/finance";
import { can } from "@/lib/permissions";
import { getMaxUploadMb } from "@/server/queries/documents";
import {
  getFinanceRequest,
  listFinanceActions,
  listFinanceAudit,
  listFinanceContactOptions,
  listFinanceDocuments,
  listFinanceLinks,
  listFinanceStatuses,
} from "@/server/queries/finance";
import { getMyAccess } from "@/server/queries/members";
import { RecordSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Finance request · SGA Platform" };

async function Content({ params }: { params: Promise<{ ref: string }> }) {
  await connection();
  const { ref } = await params;
  const [access, request] = await Promise.all([
    getMyAccess(),
    getFinanceRequest(ref),
  ]);
  if (!request) notFound();

  const [actions, documents, links, audit, statuses, contacts, maxUploadMb] =
    await Promise.all([
      listFinanceActions(request.id),
      listFinanceDocuments(request.id),
      listFinanceLinks(request.id),
      listFinanceAudit(request.id),
      listFinanceStatuses({ includeArchived: true }),
      listFinanceContactOptions(),
      getMaxUploadMb(),
    ]);
  const changes = describeFinanceChanges(audit);
  const canLog = can(access, "log_records");
  const closed = request.closedAt !== null;
  const pickable = statuses
    .filter((s) => !s.isArchived || s.id === request.statusId)
    .map(({ id, label, kind }) => ({ id, label, kind }));

  return (
    <article className="max-w-[90rem]">
      <Breadcrumb
        items={[{ label: "Finance", href: "/finance" }, { label: request.ref }]}
      />

      <header className="border-b border-line pb-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <RecordRef id={request.ref} copyable />
          <StatusBadge
            kind={FINANCE_KIND[request.statusKind]}
            label={request.statusLabel}
          />
          {request.isOverdue && (
            <StatusBadge kind="attention" size="sm" label="Overdue" />
          )}
          {request.isArchived && (
            <span className="text-table text-ink-muted">Archived</span>
          )}
          <span className="text-table text-ink-muted tabular-nums">
            Created {formatDate(request.createdAt)}
            {request.createdByName ? ` by ${request.createdByName}` : ""}
          </span>
        </div>
        <EditableTitle id={request.id} title={request.title} canEdit />
      </header>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <section aria-labelledby="description">
            <h2
              id="description"
              className="mb-2 font-display text-lead font-semibold text-ink"
            >
              What it is for
            </h2>
            <EditableProse
              id={request.id}
              field="description"
              label="Description"
              required
              value={request.description}
              canEdit
              empty="Describe what the money is for."
            />
          </section>

          <ActionsLog
            requestId={request.id}
            actions={actions}
            statuses={pickable}
            currentStatusId={request.statusId}
            canEdit
            today={todayIso()}
          />

          {(closed || request.outcomeNote) && (
            <section aria-labelledby="outcome">
              <h2
                id="outcome"
                className="mb-2 font-display text-lead font-semibold text-ink"
              >
                Outcome
              </h2>
              <EditableProse
                id={request.id}
                field="outcomeNote"
                label="Outcome note"
                value={request.outcomeNote}
                canEdit
                empty="Say how this ended."
              />
            </section>
          )}

          <Panel aria-labelledby="history">
            <PanelHeading id="history">History</PanelHeading>
            {changes.length === 0 ? (
              <EmptyState title="No changes yet">
                Every change to this request is listed here, with who made it
                and when.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line" data-testid="changelog">
                {changes.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-col gap-x-4 px-4 py-2 text-table sm:flex-row sm:px-5"
                  >
                    <span className="shrink-0 text-ink-muted tabular-nums sm:w-32">
                      {formatDateTime(c.occurredAt)}
                    </span>
                    <span className="min-w-0 text-ink [overflow-wrap:anywhere]">
                      {c.actor} {c.change}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <aside
          aria-label="Request details"
          className="flex min-w-0 flex-col gap-5"
        >
          <div className="rounded-panel border border-line bg-surface px-4 py-3">
            <RequestProperties
              id={request.id}
              canEdit
              requestedAmountCents={request.requestedAmountCents}
              approvedAmountCents={request.approvedAmountCents}
              poInvoiceNumber={request.poInvoiceNumber}
              dueDate={request.dueDate}
              overdue={request.isOverdue}
              sgaContactId={request.sgaContactId}
              sgaContactName={request.sgaContactName}
              rsoName={request.rsoName}
              rsoEmail={request.rsoEmail}
              contacts={contacts}
            />
            <p className="mt-2 border-t border-line pt-2 text-caption text-ink-muted tabular-nums">
              In this status since {formatDate(request.statusChangedAt)}.
              {request.closedAt && ` Closed ${formatDate(request.closedAt)}.`}
            </p>
          </div>

          <FinanceDocuments
            requestId={request.id}
            items={documents}
            canAttach={canLog}
            canEditAny={can(access, "edit_any_record")}
            memberId={access.memberId}
            maxUploadMb={maxUploadMb}
          />
          <FinanceLinks requestId={request.id} items={links} canLink={canLog} />
          <ArchiveButton requestId={request.id} archived={request.isArchived} />
        </aside>
      </div>
    </article>
  );
}

export default function Page(props: { params: Promise<{ ref: string }> }) {
  return (
    <Suspense fallback={<RecordSkeleton />}>
      <Content params={props.params} />
    </Suspense>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
