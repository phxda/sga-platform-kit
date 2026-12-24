import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { DeadlineList } from "@/components/dashboard/dashboard-lists";
import { MyPendingMinutes } from "@/components/minutes/my-pending-minutes";
import { MyFinanceRequests } from "@/components/finance/finance-attention";
import { PendingUpdateRequests } from "@/components/initiatives/pending-update-requests";
import {
  AssignedInitiatives,
  type AssignedInitiative,
} from "@/components/my-work/assigned-initiatives";
import { Notebook } from "@/components/my-work/notebook";
import { PeriodPicker } from "@/components/my-work/period-picker";
import { PostUpdateButton } from "@/components/my-work/post-update-button";
import { QuickLogBar } from "@/components/my-work/quick-log-bar";
import { RecentCommunications } from "@/components/my-work/recent-communications";
import { ExportLink } from "@/components/exports/export-link";
import { SenatorReport } from "@/components/reports/senator-report";
import { AddNextAction } from "@/components/tasks/add-next-action";
import { TaskSection } from "@/components/tasks/task-lists";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { todayIso } from "@/lib/dates";
import { parseFilters } from "@/lib/filters";
import { attentionSummary } from "@/lib/my-work";
import { can, type Access } from "@/lib/permissions";
import { quickActionsFor } from "@/lib/quick-actions";
import { periodFilters, recordsHref } from "@/lib/reports";
import { partitionTasks } from "@/lib/tasks";
import { listUpcomingDeadlines } from "@/server/queries/dashboard";
import {
  getCommunicationOptions,
  listCommunicationRows,
} from "@/server/queries/communications";
import { resolvePeriod } from "@/server/queries/filters";
import {
  getInitiativeListOptions,
  listInitiativeRows,
} from "@/server/queries/initiative-list";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { getSenatorReportMetrics } from "@/server/queries/metrics";
import {
  listMyOverdueUpdateIds,
  listMyOwnerRoles,
  listPendingRequestsOn,
  listReportInitiatives,
  mineFilters,
} from "@/server/queries/my-work";
import { listMyPendingMinutes, minutesOffered } from "@/server/queries/minutes";
import { listMyFinanceAttention } from "@/server/queries/finance";
import { listMyNotebook, listSharedByOthers } from "@/server/queries/notebook";
import { listTasks } from "@/server/queries/tasks";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "My Work · SGA Platform" };

type SearchParams = Record<string, string | string[] | undefined>;

function queryOf(params: SearchParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    query.set(key, Array.isArray(value) ? value.join(",") : value);
  }
  return query.toString();
}

/** How many recent communications and upcoming deadlines the side column lists. */
const SIDE_ROWS = 6;

async function Report({
  access,
  memberId,
  searchParams,
}: {
  access: Access;
  memberId: string;
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const parsed = parseFilters(params);
  // Only the period is the member's to set here: the report is about their own work.
  const filters = { ...parseFilters({}), from: parsed.from, to: parsed.to };
  const [period, metrics] = await Promise.all([
    resolvePeriod(filters),
    getSenatorReportMetrics({ memberId, filters }),
  ]);
  const initiatives = await listReportInitiatives([
    ...(metrics.scalars.completed?.ids ?? []),
    ...(metrics.scalars.discontinued?.ids ?? []),
    ...(metrics.scalars.collaborations?.ids ?? []),
  ]);
  void access;
  const links = periodFilters(filters, period);
  const exportQs = new URLSearchParams({
    report: "senator",
    subject: memberId,
    from: period.from,
    to: period.to,
  }).toString();
  return (
    <SenatorReport
      metrics={metrics}
      initiatives={initiatives}
      period={period}
      picker={
        <div className="flex flex-wrap items-center gap-2">
          <PeriodPicker query={queryOf(params)} period={period} />
          <ExportLink
            href={`/api/export/csv/report?${exportQs}`}
            size="sm"
            data-testid="export-csv"
          />
          <ExportLink
            href={`/api/export/pdf/report?${exportQs}`}
            size="sm"
            data-testid="export-pdf"
          >
            Download PDF
          </ExportLink>
        </div>
      }
      linkFor={(key, group) =>
        recordsHref({ report: "senator", key, group, subject: memberId }, links)
      }
    />
  );
}

async function Content({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await connection();
  const access = await getMyAccess();
  const me = access.memberId;
  if (!me) {
    return (
      <>
        <h1 className="font-display text-title font-semibold">My Work</h1>
        <Panel className="mt-5">
          <EmptyState title="No member profile">
            My Work shows the work of a signed-in SGA member.
          </EmptyState>
        </Panel>
      </>
    );
  }

  const today = todayIso();
  const mine = mineFilters(me);
  const readsSharedNotebooks = can(access, "read_shared_notebooks");

  const [
    tasks,
    initiativeList,
    options,
    overdueUpdateIds,
    roles,
    communications,
    commOptions,
    deadlines,
    notebook,
    sharedByOthers,
    members,
    financeRows,
    pendingMinutes,
  ] = await Promise.all([
    listTasks({ ownerId: me }),
    listInitiativeRows(
      { filters: mine, scope: "involving", customFilters: {} },
      access,
    ),
    getInitiativeListOptions(),
    listMyOverdueUpdateIds(me),
    listMyOwnerRoles(me),
    listCommunicationRows({
      filters: mine,
      status: [],
      channel: [],
      q: "",
      customFilters: {},
    }),
    getCommunicationOptions(),
    listUpcomingDeadlines(mine, today, SIDE_ROWS),
    listMyNotebook(me),
    readsSharedNotebooks ? listSharedByOthers(me) : Promise.resolve(null),
    getMemberDirectory(),
    // Empty (and not even queried) for a member without finance access.
    listMyFinanceAttention(me),
    // Suggestions from minutes this member uploaded and has not decided yet.
    listMyPendingMinutes(me),
  ]);

  const statusById = new Map(options.statuses.map((s) => [s.id, s]));
  const assigned: AssignedInitiative[] = initiativeList.rows
    .filter((r) => r.closedAt === null)
    .map((r) => ({
      id: r.id,
      ref: r.ref,
      title: r.title,
      status: statusById.get(r.statusId) ?? null,
      role: roles.get(r.id) ?? ("originator" as const),
      targetDate: r.targetDate,
      lastUpdateAt: r.lastUpdateAt,
      updateOverdue: overdueUpdateIds.has(r.id),
      canEdit: r.canEdit,
    }))
    .sort(
      (a, b) =>
        Number(b.updateOverdue) - Number(a.updateOverdue) ||
        a.targetDate.localeCompare(b.targetDate) ||
        a.ref.localeCompare(b.ref),
    );

  const requests = (
    await listPendingRequestsOn(
      assigned.filter((i) => i.canEdit).map((i) => i.id),
    )
  ).map((r) => ({ ...r, initiative: r.initiative }));

  const { upcoming, overdue } = partitionTasks(tasks, today);
  const activeMembers = members
    .filter((m) => m.active)
    .map((m) => ({ id: m.id, name: m.name }));
  const commStatus = new Map(commOptions.statuses.map((s) => [s.id, s]));
  const canLog = can(access, "log_records");
  const hasFinance = can(access, "finance_access");

  return (
    <>
      <h1 className="font-display text-title font-semibold">My Work</h1>
      <p data-testid="my-work-summary" className="mt-1 text-ink-muted">
        {attentionSummary({
          overdueFollowUps: overdue.length,
          overdueUpdates: assigned.filter((i) => i.updateOverdue).length,
          updateRequests: requests.length,
          financeRequests: hasFinance ? financeRows.length : undefined,
          minutesSuggestions: pendingMinutes.reduce((n, m) => n + m.pending, 0),
        })}
      </p>

      <div className="mt-5">
        <QuickLogBar
          actions={quickActionsFor(access, { minutes: await minutesOffered() })}
        />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <TaskSection
            id="overdue-follow-ups"
            title="Overdue follow-ups"
            tasks={overdue}
            today={today}
            overdue
            dueEditable
            emptyTitle="No overdue follow-ups"
            emptyText="Follow-ups and next actions past their due date appear here until you finish them or move the date."
          />
          <AssignedInitiatives rows={assigned} today={today} />
          <TaskSection
            id="next-actions"
            title="Next actions"
            tasks={upcoming}
            today={today}
            dueEditable
            emptyTitle="No upcoming next actions"
            emptyText="What you need to do next, with a due date, appears here."
            footer={
              canLog ? (
                <div className="border-t border-line">
                  <AddNextAction
                    members={activeMembers}
                    defaultOwnerId={me}
                    canAdd={canLog}
                    label="Add next action"
                  />
                </div>
              ) : null
            }
          />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <PendingUpdateRequests
            requests={requests}
            viewerId={me}
            canEdit
            action={(request) =>
              request.initiative ? (
                <PostUpdateButton reference={request.initiative.ref} />
              ) : null
            }
          />
          <MyPendingMinutes rows={pendingMinutes} />
          {hasFinance && <MyFinanceRequests rows={financeRows} />}
          <DeadlineList rows={deadlines} />
          <RecentCommunications
            rows={communications.rows.slice(0, SIDE_ROWS)}
            statusOf={(id) => {
              const s = commStatus.get(id);
              return s ? { label: s.label, kind: s.kind } : null;
            }}
          />
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-5">
        <Notebook entries={notebook} sharedByOthers={sharedByOthers} />
        {can(access, "own_senator_report") && (
          <Suspense fallback={<Skeleton className="h-64" />}>
            <Report access={access} memberId={me} searchParams={searchParams} />
          </Suspense>
        )}
      </div>
    </>
  );
}

export default function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
