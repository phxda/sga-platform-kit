import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import {
  CompletedList,
  DeadlineList,
} from "@/components/dashboard/dashboard-lists";
import {
  OutcomeChart,
  StatusChart,
  type OutcomeSlice,
  type StatusSlice,
} from "@/components/dashboard/distribution-charts";
import {
  NeedsAttention,
  type AttentionData,
} from "@/components/dashboard/needs-attention";
import { SummaryStrip } from "@/components/dashboard/summary-strip";
import { FinanceBlock } from "@/components/finance/finance-attention";
import { FilterBar } from "@/components/filters/filter-bar";
import type { Assignee } from "@/components/ui/combobox";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { periodName } from "@/lib/dashboard";
import { formatDateWeekday, todayIso } from "@/lib/dates";
import { parseFilters, type Filters } from "@/lib/filters";
import {
  ESCALATED_KEYS,
  NEEDS_ATTENTION_KEYS,
  type DashboardCards,
  type ScalarMetricKey,
} from "@/lib/metrics";
import type { Access } from "@/lib/permissions";
import { ownerKey } from "@/lib/schemas/initiative";
import {
  getDashboardContext,
  listMetricInitiatives,
  listOpenBlockers,
  listOverdueFollowUps,
  listPendingCommunications,
  listUpcomingDeadlines,
  type DashboardContext,
  type Deadline,
  type InitiativeBrief,
} from "@/server/queries/dashboard";
import { getFinanceSummary } from "@/server/queries/finance";
import { resolvePeriod } from "@/server/queries/filters";
import {
  getInitiativeListOptions,
  type InitiativeListOptions,
} from "@/server/queries/initiative-list";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import {
  getDashboardCards,
  getMetrics,
  type OrganizationMetrics,
} from "@/server/queries/metrics";

export const metadata: Metadata = { title: "Home Dashboard · SGA Platform" };

type SearchParams = Record<string, string | string[] | undefined>;

function queryOf(params: SearchParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    query.set(key, Array.isArray(value) ? value.join(",") : value);
  }
  return query.toString();
}

/** The metrics the page reads besides the cards: Needs attention and the two charts. */
const PAGE_METRICS = [
  ...NEEDS_ATTENTION_KEYS,
  ...Object.values(ESCALATED_KEYS),
  "status_distribution",
  "outcome_distribution",
] as const;

// ---------------------------------------------------------------------------------------
// Sections. The page starts every read at once and hands each section its promises, so the
// slowest read never holds up the rest: each section streams in when its own data is ready.
// ---------------------------------------------------------------------------------------

async function Cards({
  cards,
  context,
  filters,
}: {
  cards: Promise<DashboardCards>;
  context: Promise<DashboardContext>;
  filters: Filters;
}) {
  const [data, ctx] = await Promise.all([cards, context]);
  return (
    <SummaryStrip
      cards={data.cards}
      filters={filters}
      previousName={periodName(data.previousPeriod, ctx.terms)}
    />
  );
}

async function Attention({
  metrics,
  lists,
  context,
  access,
  assignees,
  filters,
  today,
}: {
  metrics: Promise<OrganizationMetrics>;
  lists: Promise<
    Pick<
      AttentionData,
      "overdue" | "blockers" | "pending" | "followUps" | "unowned"
    >
  >;
  context: Promise<DashboardContext>;
  access: Access;
  assignees: Assignee[];
  filters: Filters;
  today: string;
}) {
  const [m, rows, ctx] = await Promise.all([metrics, lists, context]);
  const value = (key: ScalarMetricKey) => m.scalars[key];
  const totals = Object.fromEntries(
    NEEDS_ATTENTION_KEYS.map((key) => [key, value(key)?.value ?? 0]),
  ) as AttentionData["totals"];
  const escalated = new Set([
    ...(value("overdue_updates_escalated")?.ids ?? []),
    ...(value("followups_overdue_escalated")?.ids ?? []),
  ]);
  return (
    <NeedsAttention
      data={{ totals, escalated, ...rows }}
      filters={filters}
      today={today}
      access={access}
      context={ctx}
      assignees={assignees}
    />
  );
}

async function Charts({
  metrics,
  options,
  filters,
}: {
  metrics: Promise<OrganizationMetrics>;
  options: InitiativeListOptions;
  filters: Filters;
}) {
  const m = await metrics;
  const byStatus = m.groups.status_distribution ?? {};
  const byOutcome = m.groups.outcome_distribution ?? {};
  const statuses: StatusSlice[] = options.statuses
    .map((s) => ({
      id: s.id,
      label: s.label,
      kind: s.kind,
      count: byStatus[s.id]?.value ?? 0,
      archived: s.isArchived,
    }))
    .filter((s) => !s.archived || s.count > 0);
  const outcomes: OutcomeSlice[] = [
    ...options.outcomes.map((o) => ({
      id: o.id,
      label: o.label,
      count: byOutcome[o.id]?.value ?? 0,
    })),
    // An archived outcome still counts while closed initiatives carry it.
    ...Object.entries(byOutcome)
      .filter(([id]) => !options.outcomes.some((o) => o.id === id))
      .map(([id, v]) => ({
        id,
        label: "Archived outcome",
        count: v.value ?? 0,
      })),
  ];
  return (
    <>
      <StatusChart slices={statuses} filters={filters} />
      <OutcomeChart slices={outcomes} filters={filters} />
    </>
  );
}

async function Completed({
  rows,
  filters,
}: {
  rows: Promise<InitiativeBrief[]>;
  filters: Filters;
}) {
  return <CompletedList rows={await rows} filters={filters} />;
}

async function Deadlines({ rows }: { rows: Promise<Deadline[]> }) {
  return <DeadlineList rows={await rows} />;
}

async function FinanceSection() {
  const summary = await getFinanceSummary();
  return summary ? <FinanceBlock summary={summary} /> : null;
}

function PanelSkeleton({ rows = 4, label }: { rows?: number; label: string }) {
  return (
    <Panel>
      <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
        <span className="sr-only">Loading {label}</span>
        <Skeleton className="h-5 w-40" />
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
    </Panel>
  );
}

function StripSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-panel border border-line bg-line sm:grid-cols-4 xl:grid-cols-7">
      {Array.from({ length: 7 }, (_, i) => (
        <div
          key={i}
          className={
            i === 6
              ? "col-span-2 min-h-28 bg-surface px-4 py-3.5 xl:col-span-1"
              : "min-h-28 bg-surface px-4 py-3.5"
          }
        >
          <Skeleton className="w-24" />
          <Skeleton className="mt-3 h-8 w-12" />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------------------

function scopeLine(filters: Filters, options: InitiativeListOptions): string {
  const chosen = options.committees.filter((c) =>
    filters.committee.includes(c.id),
  );
  if (chosen.length === 0) return "All committees";
  if (chosen.length === 1) return chosen[0]!.name;
  return `${chosen.length} committees`;
}

async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await connection();
  const params = await searchParams;
  const filters = parseFilters(params);
  const query = queryOf(params);
  const today = todayIso();

  // Every read starts here, in parallel.
  const accessP = getMyAccess();
  const context = accessP.then(getDashboardContext);
  const cards = getDashboardCards({ filters });
  const metrics = getMetrics({ filters, keys: [...PAGE_METRICS] });
  const lists = Promise.all([
    listMetricInitiatives("overdue_updates", filters),
    listOpenBlockers(filters),
    listPendingCommunications(filters),
    listOverdueFollowUps(filters),
    listMetricInitiatives("unowned", filters),
  ]).then(([overdue, blockers, pending, followUps, unowned]) => ({
    overdue,
    blockers,
    pending,
    followUps,
    unowned,
  }));
  const completed = listMetricInitiatives("initiatives_completed", filters);
  const deadlines = listUpcomingDeadlines(filters, today);
  // Sections await these; a failure surfaces there, not as an unhandled rejection here.
  for (const p of [context, cards, metrics, lists, completed, deadlines])
    p.catch(() => {});

  const [access, options, period, members] = await Promise.all([
    accessP,
    getInitiativeListOptions(),
    resolvePeriod(filters),
    getMemberDirectory(),
  ]);
  const assignees: Assignee[] = [
    ...members
      .filter((m) => m.active)
      .map((m): Assignee => ({
        kind: "member",
        id: ownerKey({ kind: "member", id: m.id }),
        name: m.name,
      })),
    ...options.committees.map((c): Assignee => ({
      kind: "committee",
      id: ownerKey({ kind: "committee", id: c.id }),
      name: c.name,
    })),
  ];
  const statusOrOutcome =
    filters.status.length > 0 || filters.outcome.length > 0;

  return (
    <div className="flex max-w-[90rem] flex-col gap-5">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <h1 className="font-display text-title font-extrabold tracking-[-0.015em] text-ink">
            Home Dashboard
          </h1>
          <p className="text-table text-ink-muted">
            {scopeLine(filters, options)}, through {formatDateWeekday(today)}
          </p>
        </div>
        <FilterBar
          query={query}
          filters={filters}
          period={period}
          collapseOnPhone
          periodHelp="Initiatives active in this period, and the communications and follow-ups still open at its end."
          options={{
            committee: options.committees.map((c) => ({
              value: c.id,
              label: c.name,
            })),
            member: options.members.map((m) => ({
              value: m.id,
              label: m.name,
            })),
            status: options.statuses
              .filter((s) => !s.isArchived)
              .map((s) => ({ value: s.id, label: s.label })),
            outcome: options.outcomes.map((o) => ({
              value: o.id,
              label: o.label,
            })),
            department: options.departments.map((d) => ({
              value: d.id,
              label: d.name,
            })),
            contact: options.contacts.map((c) => ({
              value: c.id,
              label: c.name,
            })),
          }}
        />
        {statusOrOutcome && (
          <p className="text-caption text-ink-muted">
            Status and outcome narrow the initiative figures only.
            Communications and follow-ups are not filtered by them.
          </p>
        )}
      </header>

      <Suspense fallback={<StripSkeleton />}>
        <Cards cards={cards} context={context} filters={filters} />
      </Suspense>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <Suspense
            fallback={<PanelSkeleton rows={8} label="Needs attention" />}
          >
            <Attention
              metrics={metrics}
              lists={lists}
              context={context}
              access={access}
              assignees={assignees}
              filters={filters}
              today={today}
            />
          </Suspense>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Suspense
            fallback={
              <>
                <PanelSkeleton rows={7} label="status chart" />
                <PanelSkeleton rows={4} label="outcomes" />
              </>
            }
          >
            <Charts metrics={metrics} options={options} filters={filters} />
          </Suspense>
        </div>
      </div>

      <Suspense fallback={null}>
        <FinanceSection />
      </Suspense>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Suspense fallback={<PanelSkeleton label="recently completed" />}>
          <Completed rows={completed} filters={filters} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton label="upcoming deadlines" />}>
          <Deadlines rows={deadlines} />
        </Suspense>
      </div>
    </div>
  );
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={null}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}
