import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { csvHref, ExportLink } from "@/components/exports/export-link";
import { FilterBar } from "@/components/filters/filter-bar";
import { MetricBanner } from "@/components/filters/metric-banner";
import { InitiativeKanban } from "@/components/initiatives/initiative-kanban";
import { InitiativeTable } from "@/components/initiatives/initiative-table";
import { RecentlyCompleted } from "@/components/initiatives/recently-completed";
import { ScopeSwitch } from "@/components/initiatives/scope-switch";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { cx } from "@/lib/cx";
import { memberNames } from "@/lib/custom-fields/engine";
import {
  hasCustomFieldFilters,
  parseCustomFieldFilters,
} from "@/lib/custom-fields/filters";
import { todayIso } from "@/lib/dates";
import { hasFilters, parseFilters } from "@/lib/filters";
import {
  INITIATIVE_VIEWS,
  parseViewParams,
  SCOPE_LABELS,
  scopesFor,
  VIEW_LABELS,
  type InitiativeView,
} from "@/lib/initiative-views";
import {
  isGroupMetric,
  metricLabel,
  parseMetricParam,
  withoutMetric,
  type MetricLink,
} from "@/lib/metric-links";
import { isStatusKind } from "@/lib/metrics";
import { can } from "@/lib/permissions";
import { DEFAULT_STATUS_LABEL } from "@/lib/status-kinds";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { resolvePeriod } from "@/server/queries/filters";
import {
  getInitiativeListOptions,
  listInitiativeRows,
} from "@/server/queries/initiative-list";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Initiatives · SGA Platform" };

type SearchParams = Record<string, string | string[] | undefined>;

/** The page's query string as the client components see it. */
function queryOf(params: SearchParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    query.set(key, Array.isArray(value) ? value.join(",") : value);
  }
  return query.toString();
}

/** A link to another view that keeps the shared filters, scope and the rest. */
function viewHref(query: string, view: InitiativeView): string {
  const params = new URLSearchParams(query);
  params.delete("page");
  if (view === "table") params.delete("view");
  else params.set("view", view);
  const next = params.toString();
  return next ? `/initiatives?${next}` : "/initiatives";
}

/** The name of the status, outcome, committee or category a chart segment opened. */
function groupLabel(
  metric: MetricLink,
  options: Awaited<ReturnType<typeof getInitiativeListOptions>>,
): string | undefined {
  if (!isGroupMetric(metric.key) || !metric.group) return undefined;
  const id = metric.group;
  return (
    options.statuses.find((s) => s.id === id)?.label ??
    options.outcomes.find((o) => o.id === id)?.label ??
    options.committees.find((c) => c.id === id)?.name ??
    (isStatusKind(id) ? DEFAULT_STATUS_LABEL[id] : undefined)
  );
}

async function Content({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await connection();
  const params = await searchParams;
  const query = queryOf(params);
  const [access, defs, options, members] = await Promise.all([
    getMyAccess(),
    getCustomFieldDefs("initiative"),
    getInitiativeListOptions(),
    getMemberDirectory(),
  ]);
  const filters = parseFilters(params);
  const customFilters = parseCustomFieldFilters(params, defs);
  const view = parseViewParams(params, access, defs);
  const completed = view.view === "completed";
  const metric = parseMetricParam(params, "initiatives");
  const [period, list] = await Promise.all([
    resolvePeriod(filters),
    listInitiativeRows(
      {
        filters,
        scope: view.scope,
        customFilters,
        closedOnly: completed,
        metric,
      },
      access,
    ),
  ]);
  const filtered = hasFilters(filters) || hasCustomFieldFilters(customFilters);
  const today = todayIso();
  const scopes = scopesFor(access);

  const truncated = list.total > list.rows.length;
  const summary = (
    <p className="text-table text-ink-muted" data-testid="result-count">
      <span className="tabular-nums">{list.total}</span>{" "}
      {list.total === 1 ? "initiative" : "initiatives"}
      {truncated && (
        <>
          {" "}
          <span className="text-caption">
            (showing the first {list.rows.length}; narrow the filters to see the
            rest)
          </span>
        </>
      )}
    </p>
  );
  const empty = (
    <EmptyState
      title={filtered ? "No initiatives match" : "No initiatives here"}
    >
      {completed
        ? "Completed and abandoned initiatives appear here, newest first."
        : filtered
          ? "Try a different scope, widen the period, or clear the filters."
          : `Nothing in "${SCOPE_LABELS[view.scope]}" for this period. Try another scope.`}
    </EmptyState>
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-title font-semibold">Initiatives</h1>
        <div className="flex flex-wrap gap-2">
          <ExportLink href={csvHref("initiatives", query)} />
          <Link href="/decisions" className={buttonClass("secondary")}>
            Decisions
          </Link>
          {can(access, "create_initiative") && (
            <Link href="/initiatives/new" className={buttonClass("primary")}>
              New initiative
            </Link>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <nav aria-label="Initiative views" className="flex flex-wrap gap-1">
          {INITIATIVE_VIEWS.map((v) => (
            <Link
              key={v}
              href={viewHref(query, v)}
              aria-current={view.view === v ? "page" : undefined}
              className={cx(
                "rounded-control px-3 py-1.5 text-table font-semibold",
                view.view === v
                  ? "bg-brand text-on-brand"
                  : "text-ink-muted hover:bg-surface-hover hover:text-ink",
              )}
            >
              {VIEW_LABELS[v]}
            </Link>
          ))}
        </nav>
        {completed || metric ? (
          <p className="text-table text-ink-muted">
            Everyone&rsquo;s initiatives, whoever leads them
          </p>
        ) : (
          <ScopeSwitch query={query} scopes={scopes} value={view.scope} />
        )}
      </div>

      {metric && (
        <div className="mt-4">
          <MetricBanner
            label={metricLabel(metric, groupLabel(metric, options))}
            count={list.total}
            noun={["initiative", "initiatives"]}
            clearHref={withoutMetric("/initiatives", query)}
            clearLabel="Show every initiative"
          />
        </div>
      )}

      <div className="mt-4">
        <FilterBar
          query={query}
          filters={filters}
          period={period}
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
          custom={{ defs, value: customFilters, members }}
        />
      </div>

      <Panel className="mt-4" aria-labelledby="results">
        <h2 id="results" className="sr-only">
          {VIEW_LABELS[view.view]}
        </h2>
        {view.view === "table" && (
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
            today={today}
            filtered={filtered}
          />
        )}
        {view.view !== "table" && (
          <>
            <div className="border-b border-line px-4 py-2 sm:px-5">
              {summary}
            </div>
            {list.rows.length === 0 ? (
              empty
            ) : completed ? (
              <RecentlyCompleted rows={list.rows} statuses={options.statuses} />
            ) : (
              <InitiativeKanban
                rows={list.rows}
                statuses={options.statuses}
                outcomes={options.outcomes}
                abandonStatusId={options.abandonStatusId}
                today={today}
              />
            )}
          </>
        )}
      </Panel>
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
