import { ExportLink } from "@/components/exports/export-link";
import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Assignments } from "@/components/committees/assignments";
import { ReportControls } from "@/components/committees/report-controls";
import { CommitteeTabs } from "@/components/committees/committee-tabs";
import { InitiativeKanban } from "@/components/initiatives/initiative-kanban";
import { InitiativeTable } from "@/components/initiatives/initiative-table";
import { PeriodPicker } from "@/components/my-work/period-picker";
import { RecentCommunications } from "@/components/my-work/recent-communications";
import { CommitteeReport } from "@/components/reports/committee-report";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { cx } from "@/lib/cx";
import { memberNames } from "@/lib/custom-fields/engine";
import { todayIso } from "@/lib/dates";
import { EMPTY_FILTERS, parseFilters } from "@/lib/filters";
import { parseViewParams } from "@/lib/initiative-views";
import {
  canSeeCommitteeReport,
  parseTab,
  tabsFor,
  type CommitteeTab,
} from "@/lib/committees";
import { periodFilters, recordsHref } from "@/lib/reports";
import { MinutesList } from "@/components/minutes/minutes-list";
import { listCommitteeMinutes, minutesOffered } from "@/server/queries/minutes";
import { can } from "@/lib/permissions";
import { getCommitteeAssignments } from "@/server/queries/committees";
import {
  getCommunicationOptions,
  listCommunicationRows,
} from "@/server/queries/communications";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { resolvePeriod } from "@/server/queries/filters";
import {
  getInitiativeListOptions,
  listInitiativeRows,
} from "@/server/queries/initiative-list";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { getCommitteeReportMetrics } from "@/server/queries/metrics";
import { getCommitteePage } from "@/server/queries/people";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Committee · SGA Platform" };

type SearchParams = Record<string, string | string[] | undefined>;
type Page = NonNullable<Awaited<ReturnType<typeof getCommitteePage>>>;

const ROLE_LABEL = { chair: "Chair", vice_chair: "Vice Chair" } as const;

function queryOf(params: SearchParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    query.set(key, Array.isArray(value) ? value.join(",") : value);
  }
  return query.toString();
}

function MembersTab({ members }: { members: Page["members"] }) {
  return (
    <Panel aria-labelledby="committee-members">
      <PanelHeading
        id="committee-members"
        aside={<span className="tabular-nums">{members.length}</span>}
      >
        Members
      </PanelHeading>
      {members.length === 0 ? (
        <EmptyState title="No members yet">
          Members assigned to this committee will appear here.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {members.map((m) => (
            <li
              key={m.id}
              className="flex items-center justify-between gap-3 px-4 py-3 text-table sm:px-5"
            >
              <Link
                href={`/members/${m.id}`}
                className="font-medium text-ink-link hover:underline"
              >
                {m.name}
              </Link>
              {m.role ? (
                <span
                  data-testid="committee-role"
                  className="rounded-control bg-surface-sunken px-2 py-0.5 text-caption font-semibold text-ink-muted"
                >
                  {ROLE_LABEL[m.role]}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

async function InitiativesTab({
  committeeId,
  params,
}: {
  committeeId: string;
  params: SearchParams;
}) {
  const [access, defs, options, members] = await Promise.all([
    getMyAccess(),
    getCustomFieldDefs("initiative"),
    getInitiativeListOptions(),
    getMemberDirectory(),
  ]);
  const query = queryOf(params);
  const period = parseFilters(params);
  const filters = {
    ...EMPTY_FILTERS,
    from: period.from,
    to: period.to,
    committee: [committeeId],
  };
  const view = parseViewParams(params, access, defs);
  const board = view.view === "kanban";
  const list = await listInitiativeRows(
    { filters, scope: "all", customFilters: {} },
    access,
  );
  const link = (v: "table" | "kanban") => {
    const next = new URLSearchParams(query);
    next.delete("page");
    if (v === "table") next.delete("view");
    else next.set("view", v);
    return `/committees/${committeeId}?${next.toString()}`;
  };
  const openIn = new URLSearchParams({ committee: committeeId });
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Initiative views" className="flex gap-1">
          {(["table", "kanban"] as const).map((v) => (
            <Link
              key={v}
              href={link(v)}
              aria-current={(v === "kanban") === board ? "page" : undefined}
              className={cx(
                "rounded-control px-3 py-1.5 text-table font-semibold",
                (v === "kanban") === board
                  ? "bg-brand text-on-brand"
                  : "text-ink-muted hover:bg-surface-hover hover:text-ink",
              )}
            >
              {v === "table" ? "Table" : "Kanban"}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <p
            className="text-table text-ink-muted"
            data-testid="committee-initiative-count"
          >
            <span className="tabular-nums">{list.total}</span>{" "}
            {list.total === 1 ? "initiative" : "initiatives"}
          </p>
          <Link
            href={`/initiatives?${openIn.toString()}`}
            className={buttonClass("secondary", "sm")}
          >
            Open in Initiatives
          </Link>
        </div>
      </div>
      <Panel className="mt-4" aria-labelledby="committee-initiatives">
        <h2 id="committee-initiatives" className="sr-only">
          Initiatives
        </h2>
        {board ? (
          list.rows.length === 0 ? (
            <EmptyState title="No initiatives here">
              Initiatives this committee owns or that fall under its category
              appear here.
            </EmptyState>
          ) : (
            <InitiativeKanban
              rows={list.rows}
              statuses={options.statuses}
              outcomes={options.outcomes}
              abandonStatusId={options.abandonStatusId}
              today={todayIso()}
            />
          )
        ) : (
          <InitiativeTable
            rows={list.rows}
            total={list.total}
            statuses={options.statuses}
            defs={defs}
            members={memberNames(members)}
            query={query}
            columns={view.columns}
            sort={view.sort}
            page={view.page}
            today={todayIso()}
            filtered
          />
        )}
      </Panel>
    </>
  );
}

async function CommunicationsTab({ committeeId }: { committeeId: string }) {
  const [list, options] = await Promise.all([
    listCommunicationRows({
      filters: { ...EMPTY_FILTERS, committee: [committeeId] },
      status: [],
      channel: [],
      q: "",
      customFilters: {},
    }),
    getCommunicationOptions(),
  ]);
  const status = new Map(options.statuses.map((s) => [s.id, s]));
  return (
    <RecentCommunications
      rows={list.rows}
      title={`Communications (${list.total})`}
      href={`/communications?committee=${committeeId}`}
      emptyText="Communications for this committee's initiatives or members appear here."
      statusOf={(id) => {
        const s = status.get(id);
        return s ? { label: s.label, kind: s.kind } : null;
      }}
    />
  );
}

async function MinutesTab({
  committeeId,
  canUpload,
}: {
  committeeId: string;
  canUpload: boolean;
}) {
  const [rows, offered] = await Promise.all([
    listCommitteeMinutes(committeeId),
    minutesOffered(),
  ]);
  return (
    <MinutesList
      committeeId={committeeId}
      rows={rows}
      canUpload={canUpload && offered}
    />
  );
}

async function AssignmentsTab({
  committeeId,
  members,
}: {
  committeeId: string;
  members: Page["members"];
}) {
  const [assignments, options] = await Promise.all([
    getCommitteeAssignments(
      committeeId,
      members.map((m) => m.id),
    ),
    getInitiativeListOptions(),
  ]);
  const status = new Map(options.statuses.map((s) => [s.id, s]));
  return (
    <Assignments
      members={members}
      assignments={assignments}
      statusOf={(id) => {
        const s = status.get(id);
        return s ? { label: s.label, kind: s.kind } : null;
      }}
    />
  );
}

/**
 * The report tab. The numbers are read only when asked for (`report=1`), and only for the
 * committee's leads and Leadership; the database function refuses anyone else.
 */
async function ReportTab({
  committeeId,
  committeeName,
  members,
  params,
}: {
  committeeId: string;
  committeeName: string;
  members: Page["members"];
  params: SearchParams;
}) {
  const parsed = parseFilters(params);
  const filters = { ...EMPTY_FILTERS, from: parsed.from, to: parsed.to };
  const period = await resolvePeriod(filters);
  const query = queryOf(params);
  const generate = new URLSearchParams(query);
  generate.set("tab", "report");
  generate.set("report", "1");
  const exportQs = new URLSearchParams({
    report: "committee",
    subject: committeeId,
    from: period.from,
    to: period.to,
  }).toString();
  const generated = params.report === "1";
  const metrics = generated
    ? await getCommitteeReportMetrics({ committeeId, filters })
    : null;
  return (
    <div className="flex flex-col gap-5">
      <ReportControls
        picker={
          <div className="flex flex-wrap items-center gap-2">
            <PeriodPicker query={query} period={period} />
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
        generateHref={`/committees/${committeeId}?${generate.toString()}`}
        generated={generated}
      />
      {metrics && (
        <CommitteeReport
          committeeName={committeeName}
          metrics={metrics}
          period={period}
          members={members}
          linkFor={(key, group) =>
            recordsHref(
              { report: "committee", key, group, subject: committeeId },
              periodFilters(filters, period),
            )
          }
        />
      )}
    </div>
  );
}

async function CommitteeContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  await connection();
  const parsed = z.guid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const query = await searchParams;
  const [page, access] = await Promise.all([
    getCommitteePage(parsed.data),
    getMyAccess(),
  ]);
  if (!page) notFound();
  const { committee, members } = page;
  const offered = tabsFor(access, committee.id);
  const tab: CommitteeTab = parseTab(query.tab, offered);
  const leads = canSeeCommitteeReport(access, committee.id);
  return (
    <>
      <Breadcrumb
        items={[
          { label: "All committees", href: "/committees?all=1" },
          { label: committee.name },
        ]}
      />
      <h1 className="font-display text-title font-semibold">
        {committee.name}
      </h1>
      {committee.description ? (
        <p className="mt-2 max-w-[68ch] text-ink-muted">
          {committee.description}
        </p>
      ) : null}
      <CommitteeTabs committeeId={committee.id} tabs={offered} current={tab} />
      <div className="mt-5" data-testid="committee-tab" data-tab={tab}>
        {tab === "members" && <MembersTab members={members} />}
        {tab === "initiatives" && (
          <InitiativesTab committeeId={committee.id} params={query} />
        )}
        {tab === "communications" && (
          <CommunicationsTab committeeId={committee.id} />
        )}
        {tab === "minutes" && (
          <Suspense fallback={<Skeleton className="h-48" />}>
            <MinutesTab
              committeeId={committee.id}
              canUpload={can(access, "log_records")}
            />
          </Suspense>
        )}
        {tab === "assignments" && leads && (
          <AssignmentsTab committeeId={committee.id} members={members} />
        )}
        {tab === "report" && leads && (
          <Suspense fallback={<Skeleton className="h-64" />}>
            <ReportTab
              committeeId={committee.id}
              committeeName={committee.name}
              members={members}
              params={query}
            />
          </Suspense>
        )}
      </div>
    </>
  );
}

export default function Page(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <CommitteeContent
        params={props.params}
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}
