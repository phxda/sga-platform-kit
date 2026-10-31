import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { FilterBar } from "@/components/filters/filter-bar";
import { CommitteeReport } from "@/components/reports/committee-report";
import {
  OrganizationReport,
  type OrganizationReportOptions,
} from "@/components/reports/organization-report";
import { PrintButton } from "@/components/reports/print-button";
import { SenatorReport } from "@/components/reports/senator-report";
import { SubjectPicker } from "@/components/reports/subject-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { cx } from "@/lib/cx";
import { formatDate, todayIso } from "@/lib/dates";
import { parseFilters, type Filters } from "@/lib/filters";
import {
  REPORT_LABELS,
  REPORT_TYPES,
  parseReportType,
  periodFilters,
  recordsHref,
  reportTitle,
  type ReportType,
} from "@/lib/reports";
import { z } from "zod";
import { getConfigList } from "@/server/queries/config-lists";
import { resolvePeriod } from "@/server/queries/filters";
import {
  getInitiativeListOptions,
  type InitiativeListOptions,
} from "@/server/queries/initiative-list";
import { getMemberDirectory } from "@/server/queries/members";
import {
  getCommitteeReportMetrics,
  getMetrics,
  getSenatorReportMetrics,
} from "@/server/queries/metrics";
import { listReportInitiatives } from "@/server/queries/my-work";

export const metadata: Metadata = {
  title: "Reports and Analytics · SGA Platform",
};

type SearchParams = Record<string, string | string[] | undefined>;

function queryOf(params: SearchParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    query.set(key, Array.isArray(value) ? value.join(",") : value);
  }
  return query.toString();
}

/** The report switcher: plain links, so the filters and the open report live in the URL. */
function ReportTabs({
  current,
  query,
}: {
  current: ReportType;
  query: string;
}) {
  return (
    <nav
      aria-label="Reports"
      className="flex flex-wrap gap-1 print:hidden"
      data-testid="report-tabs"
    >
      {REPORT_TYPES.map((type) => {
        const params = new URLSearchParams(query);
        // A subject belongs to one report: a Senator is not a committee.
        params.delete("subject");
        params.set("report", type);
        const active = type === current;
        return (
          <Link
            key={type}
            href={`/reports?${params.toString()}`}
            aria-current={active ? "page" : undefined}
            className={cx(
              "rounded-control px-3 py-1.5 text-table font-semibold",
              active
                ? "bg-brand text-on-brand"
                : "text-ink-muted hover:bg-surface-hover hover:text-ink",
            )}
          >
            {REPORT_LABELS[type]}
          </Link>
        );
      })}
    </nav>
  );
}

function filterOptions(options: InitiativeListOptions) {
  return {
    committee: options.committees.map((c) => ({ value: c.id, label: c.name })),
    member: options.members.map((m) => ({ value: m.id, label: m.name })),
    status: options.statuses
      .filter((s) => !s.isArchived)
      .map((s) => ({ value: s.id, label: s.label })),
    outcome: options.outcomes.map((o) => ({ value: o.id, label: o.label })),
    department: options.departments.map((d) => ({
      value: d.id,
      label: d.name,
    })),
    contact: options.contacts.map((c) => ({ value: c.id, label: c.name })),
  };
}

async function Organization({ filters }: { filters: Filters }) {
  const [metrics, options, categories, period] = await Promise.all([
    getMetrics({ filters }),
    getInitiativeListOptions(),
    getConfigList("categories", true),
    resolvePeriod(filters),
  ]);
  const byStatus = metrics.groups.status_distribution ?? {};
  const byCategory = metrics.groups.by_category ?? {};
  const reportOptions: OrganizationReportOptions = {
    // An archived status or policy area still counts while initiatives carry it.
    statuses: options.statuses.filter(
      (s) => !s.isArchived || (byStatus[s.id]?.value ?? 0) > 0,
    ),
    outcomes: options.outcomes,
    committees: options.committees,
    categories: categories
      .filter((c) => !c.isArchived || (byCategory[c.id]?.value ?? 0) > 0)
      .map((c) => ({ id: c.id, label: c.label })),
  };
  return (
    <OrganizationReport
      metrics={metrics}
      options={reportOptions}
      filters={filters}
      period={period}
    />
  );
}

async function SenatorView({
  filters,
  subject,
}: {
  filters: Filters;
  subject: string;
}) {
  const [members, period] = await Promise.all([
    getMemberDirectory(),
    resolvePeriod(filters),
  ]);
  const member = members.find((m) => m.id === subject);
  if (!member) return <UnknownSubject what="Senator" />;
  // The Senator chosen replaces the member filter.
  const scoped = { ...filters, member: [] };
  const metrics = await getSenatorReportMetrics({
    memberId: subject,
    filters: scoped,
  });
  const initiatives = await listReportInitiatives([
    ...(metrics.scalars.completed?.ids ?? []),
    ...(metrics.scalars.discontinued?.ids ?? []),
    ...(metrics.scalars.collaborations?.ids ?? []),
  ]);
  const links = periodFilters(scoped, period);
  return (
    <SenatorReport
      metrics={metrics}
      initiatives={initiatives}
      period={period}
      subject={{ name: member.name }}
      linkFor={(key, group) =>
        recordsHref({ report: "senator", key, group, subject }, links)
      }
    />
  );
}

async function CommitteeView({
  filters,
  subject,
}: {
  filters: Filters;
  subject: string;
}) {
  const [options, members, period] = await Promise.all([
    getInitiativeListOptions(),
    getMemberDirectory(),
    resolvePeriod(filters),
  ]);
  const committee = options.committees.find((c) => c.id === subject);
  if (!committee) return <UnknownSubject what="committee" />;
  // The committee chosen replaces the committee filter.
  const scoped = { ...filters, committee: [] };
  const metrics = await getCommitteeReportMetrics({
    committeeId: subject,
    filters: scoped,
  });
  const names = new Map(members.map((m) => [m.id, m.name]));
  const listed = Object.keys(metrics.groups.workload_led ?? {})
    .map((id) => ({ id, name: names.get(id) ?? "A former member" }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const links = periodFilters(scoped, period);
  return (
    <CommitteeReport
      committeeName={committee.name}
      metrics={metrics}
      period={period}
      members={listed}
      linkFor={(key, group) =>
        recordsHref({ report: "committee", key, group, subject }, links)
      }
    />
  );
}

function UnknownSubject({ what }: { what: string }) {
  return (
    <Panel>
      <EmptyState title={`That ${what} was not found`}>
        Choose one from the list above.
      </EmptyState>
    </Panel>
  );
}

function ChooseSubject({ what }: { what: string }) {
  return (
    <Panel>
      <EmptyState title={`Choose a ${what}`}>
        Pick one above to generate the report for the period.
      </EmptyState>
    </Panel>
  );
}

async function Reports({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await connection();
  const params = await searchParams;
  const type = parseReportType(params.report);
  const filters = parseFilters(params);
  const query = queryOf(params);
  const rawSubject = Array.isArray(params.subject)
    ? params.subject[0]
    : params.subject;
  const subject = z.guid().safeParse(rawSubject).success
    ? rawSubject
    : undefined;

  const [options, period, members] = await Promise.all([
    getInitiativeListOptions(),
    resolvePeriod(filters),
    getMemberDirectory(),
  ]);

  // Active members first; a former member's report is still one to look back on.
  const senatorOptions = [...members]
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) || a.name.localeCompare(b.name),
    )
    .map((m) => ({
      value: m.id,
      label: m.active ? m.name : `${m.name} (former)`,
    }));
  const subjectName =
    type === "senator"
      ? (members.find((m) => m.id === subject)?.name ?? null)
      : type === "committee"
        ? (options.committees.find((c) => c.id === subject)?.name ?? null)
        : null;

  return (
    <div className="flex max-w-[90rem] flex-col gap-5">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h1 className="font-display text-title font-extrabold tracking-[-0.015em] text-ink">
            Reports and Analytics
          </h1>
          <PrintButton />
        </div>
        <ReportTabs current={type} query={query} />
        <div className="flex flex-col gap-3 print:hidden">
          <FilterBar
            query={query}
            filters={filters}
            period={period}
            options={filterOptions(options)}
            notApplicable={
              type === "senator"
                ? { member: "The Senator you choose replaces this filter." }
                : type === "committee"
                  ? {
                      committee:
                        "The committee you choose replaces this filter.",
                    }
                  : {}
            }
            periodHelp="Initiatives active in this period, and the work done in it."
          />
          {type === "senator" && (
            <SubjectPicker
              query={query}
              label="Senator"
              placeholder="Choose a Senator"
              options={senatorOptions}
              value={subject ?? ""}
            />
          )}
          {type === "committee" && (
            <SubjectPicker
              query={query}
              label="Committee"
              placeholder="Choose a committee"
              options={options.committees.map((c) => ({
                value: c.id,
                label: c.name,
              }))}
              value={subject ?? ""}
            />
          )}
        </div>
        {/* On paper only: what the report is, for which period, as of when. */}
        <div className="hidden print:block" data-testid="print-header">
          <p className="font-display text-lead font-semibold">
            {reportTitle(type, subjectName)}
          </p>
          <p className="text-table">
            {formatDate(period.from)} to {formatDate(period.to)}. Printed{" "}
            {formatDate(todayIso())}.
          </p>
        </div>
      </header>

      <Suspense fallback={<Skeleton className="h-96" />}>
        {type === "organization" && <Organization filters={filters} />}
        {type === "senator" &&
          (subject ? (
            <SenatorView filters={filters} subject={subject} />
          ) : (
            <ChooseSubject what="Senator" />
          ))}
        {type === "committee" &&
          (subject ? (
            <CommitteeView filters={filters} subject={subject} />
          ) : (
            <ChooseSubject what="committee" />
          ))}
      </Suspense>
    </div>
  );
}

export default function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={null}>
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
