import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/shell/access-denied";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/dates";
import { toSearchParams, parseFilters } from "@/lib/filters";
import { can } from "@/lib/permissions";
import {
  parseRecordsParams,
  recordEntity,
  reportKeyLabel,
  type RecordsSpec,
} from "@/lib/reports";
import { isStatusKind, type MetricKey, type MetricValue } from "@/lib/metrics";
import { DEFAULT_STATUS_LABEL } from "@/lib/status-kinds";
import { getConfigList } from "@/server/queries/config-lists";
import { resolvePeriod } from "@/server/queries/filters";
import { getInitiativeListOptions } from "@/server/queries/initiative-list";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import {
  getCommitteeReportMetrics,
  getMetrics,
  getSenatorReportMetrics,
} from "@/server/queries/metrics";
import { listReportInitiatives } from "@/server/queries/my-work";
import { listRecordsBehind } from "@/server/queries/report-records";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = {
  title: "Records behind a report number · SGA Platform",
};

type SearchParams = Record<string, string | string[] | undefined>;

/** A refusal from a report function (SQLSTATE 42501): the caller may not open this report. */
function isRefusal(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "42501"
  );
}

/** What a group id names, for the line under the title. */
async function groupName(spec: RecordsSpec): Promise<string | null> {
  const { group } = spec;
  if (!group) return null;
  if (spec.report === "senator") {
    const ini = (await listReportInitiatives([group])).get(group);
    return ini ? `${ini.ref} ${ini.title}` : null;
  }
  if (spec.report === "committee")
    return (
      (await getMemberDirectory()).find((m) => m.id === group)?.name ?? null
    );
  if (isStatusKind(group)) return DEFAULT_STATUS_LABEL[group];
  const options = await getInitiativeListOptions();
  if (spec.key === "status_distribution")
    return options.statuses.find((s) => s.id === group)?.label ?? null;
  if (spec.key === "outcome_distribution")
    return options.outcomes.find((o) => o.id === group)?.label ?? null;
  if (spec.key === "by_committee")
    return options.committees.find((c) => c.id === group)?.name ?? null;
  if (spec.key === "by_category")
    return (
      (await getConfigList("categories", true)).find((c) => c.id === group)
        ?.label ?? null
    );
  return null;
}

async function Content({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await connection();
  const params = await searchParams;
  const spec = parseRecordsParams(params);
  if (!spec) {
    return (
      <>
        <h1 className="font-display text-title font-semibold">
          Records behind a number
        </h1>
        <Panel className="mt-5">
          <EmptyState title="That link is not a report number">
            Open a number from a report to see the records it counts.
          </EmptyState>
        </Panel>
      </>
    );
  }
  const access = await getMyAccess();
  const filters = parseFilters(params);
  const entity = recordEntity(spec.report, spec.key);
  if (!entity) return <AccessDenied />;

  // The report functions refuse anyone who may not open the report (D4); the organization
  // report belongs to the Reports tab, so it is checked here.
  if (spec.report === "organization" && !can(access, "reports_tab"))
    return <AccessDenied />;
  let set: {
    scalars: Partial<Record<string, MetricValue>>;
    groups: Partial<Record<string, Record<string, MetricValue>>>;
  };
  try {
    if (spec.report === "organization") {
      set = await getMetrics({ filters, keys: [spec.key as MetricKey] });
    } else if (spec.report === "senator") {
      set = await getSenatorReportMetrics({
        memberId: spec.subject!,
        filters,
      });
    } else {
      set = await getCommitteeReportMetrics({
        committeeId: spec.subject!,
        filters,
      });
    }
  } catch (error) {
    if (isRefusal(error)) return <AccessDenied />;
    throw error;
  }
  const counted = spec.group
    ? set.groups[spec.key]?.[spec.group]
    : set.scalars[spec.key];
  const ids = counted?.ids ?? [];

  const [period, rows, group, subjectName, backHref] = await Promise.all([
    resolvePeriod(filters),
    listRecordsBehind(entity, ids),
    groupName(spec),
    subjectLabel(spec),
    backLink(spec, filters, can(access, "reports_tab")),
  ]);

  const label = reportKeyLabel(spec.report, spec.key);
  return (
    <div className="flex max-w-[90rem] flex-col gap-5">
      <header className="flex flex-col gap-2">
        <Link href={backHref} className="text-ink-link underline">
          Back to the report
        </Link>
        <h1 className="font-display text-title font-semibold">{label}</h1>
        <p className="text-table text-ink-muted">
          {[subjectName, group].filter(Boolean).join(", ")}
          {subjectName || group ? ", " : ""}
          <span className="tabular-nums">
            {formatDate(period.from)} to {formatDate(period.to)}
          </span>
        </p>
      </header>
      <Panel aria-labelledby="records-heading">
        <PanelHeading
          id="records-heading"
          aside={
            <span data-testid="records-count" className="tabular-nums">
              {rows.length} {rows.length === 1 ? "record" : "records"}
            </span>
          }
        >
          Records counted
        </PanelHeading>
        {rows.length === 0 ? (
          <EmptyState title="Nothing counted">
            No records match this number for these filters.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line" data-testid="records-list">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 px-4 py-3 sm:px-5">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {r.ref && <RecordRef id={r.ref} href={r.href ?? undefined} />}
                  {r.href ? (
                    <Link
                      href={r.href}
                      className="font-medium text-ink hover:underline"
                    >
                      {r.title}
                    </Link>
                  ) : (
                    <span className="font-medium text-ink">{r.title}</span>
                  )}
                  {r.status && (
                    <StatusBadge
                      kind={r.status.kind}
                      label={r.status.label}
                      size="sm"
                    />
                  )}
                </p>
                <p className="text-table text-ink-muted">
                  {r.when && (
                    <span className="tabular-nums">
                      {r.when.label} {formatDate(r.when.at)}
                    </span>
                  )}
                  {r.when && r.detail ? ". " : ""}
                  {r.detail}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <div>
        <Link href={backHref} className={buttonClass("secondary", "sm")}>
          Back to the report
        </Link>
      </div>
    </div>
  );
}

/** The Senator or committee the number is about. */
async function subjectLabel(spec: RecordsSpec): Promise<string | null> {
  if (!spec.subject) return null;
  if (spec.report === "senator")
    return (
      (await getMemberDirectory()).find((m) => m.id === spec.subject)?.name ??
      null
    );
  const options = await getInitiativeListOptions();
  return options.committees.find((c) => c.id === spec.subject)?.name ?? null;
}

/**
 * Where "Back to the report" goes: the Reports tab for Leadership, else the surface the
 * number came from (My Work for a Senator's own report, the committee page for its leads).
 */
async function backLink(
  spec: RecordsSpec,
  filters: ReturnType<typeof parseFilters>,
  reportsTab: boolean,
): Promise<string> {
  const period = await resolvePeriod(filters);
  const params = toSearchParams(filters);
  if (reportsTab) {
    params.set("report", spec.report);
    if (spec.subject) params.set("subject", spec.subject);
    return `/reports?${params.toString()}`;
  }
  const own = new URLSearchParams({ from: period.from, to: period.to });
  if (spec.report === "senator") return `/my-work?${own.toString()}`;
  own.set("tab", "report");
  own.set("report", "1");
  return `/committees/${spec.subject}?${own.toString()}`;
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
