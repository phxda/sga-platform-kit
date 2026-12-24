import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CommunicationTable } from "@/components/communications/communication-table";
import { csvHref, ExportLink } from "@/components/exports/export-link";
import { LogCommunicationButton } from "@/components/communications/log-button";
import { SearchBox } from "@/components/communications/search-box";
import { FilterBar } from "@/components/filters/filter-bar";
import { MetricBanner } from "@/components/filters/metric-banner";
import { buttonClass } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import {
  hasCommunicationParams,
  parseCommunicationParams,
} from "@/lib/communication-views";
import {
  hasCustomFieldFilters,
  parseCustomFieldFilters,
} from "@/lib/custom-fields/filters";
import { hasFilters, parseFilters } from "@/lib/filters";
import {
  metricLabel,
  parseMetricParam,
  withoutMetric,
} from "@/lib/metric-links";
import { can } from "@/lib/permissions";
import {
  getCommunicationOptions,
  listCommunicationRows,
} from "@/server/queries/communications";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { resolvePeriod } from "@/server/queries/filters";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { getInitiativeListOptions } from "@/server/queries/initiative-list";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Communications · SGA Platform" };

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

async function Content({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await connection();
  const params = await searchParams;
  const query = queryOf(params);
  const [access, defs, options, shared, members] = await Promise.all([
    getMyAccess(),
    getCustomFieldDefs("communication"),
    getCommunicationOptions(),
    getInitiativeListOptions(),
    getMemberDirectory(),
  ]);
  const filters = parseFilters(params);
  const customFilters = parseCustomFieldFilters(params, defs);
  const own = parseCommunicationParams(params);
  const metric = parseMetricParam(params, "communications");
  const [period, list] = await Promise.all([
    resolvePeriod(filters),
    listCommunicationRows({
      filters,
      status: own.status,
      channel: own.channel,
      q: own.q,
      customFilters,
      metric:
        metric?.key === "communications_active" ||
        metric?.key === "communications_pending"
          ? metric.key
          : null,
    }),
  ]);
  const filtered =
    hasFilters(filters) ||
    hasCustomFieldFilters(customFilters) ||
    hasCommunicationParams(own);
  const notApplicable = "Status and outcome apply to initiatives only.";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-title font-semibold">
          Communications
        </h1>
        <div className="flex flex-wrap gap-2">
          <ExportLink href={csvHref("communications", query)} />
          <Link href="/decisions" className={buttonClass("secondary")}>
            Decisions
          </Link>
          {can(access, "log_records") && <LogCommunicationButton />}
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {metric ? (
          <MetricBanner
            label={metricLabel(metric)}
            count={list.total}
            noun={["communication", "communications"]}
            clearHref={withoutMetric("/communications", query)}
            clearLabel="Show the full log"
          />
        ) : (
          <SearchBox
            query={query}
            value={own.q}
            label="Search communications"
            placeholder="Search subject or summary"
          />
        )}
        <FilterBar
          query={query}
          filters={filters}
          period={period}
          periodHelp="Communications that took place in this period."
          notApplicable={{ status: notApplicable, outcome: notApplicable }}
          options={{
            committee: shared.committees.map((c) => ({
              value: c.id,
              label: c.name,
            })),
            member: shared.members.map((m) => ({ value: m.id, label: m.name })),
            status: [],
            outcome: [],
            department: shared.departments.map((d) => ({
              value: d.id,
              label: d.name,
            })),
            contact: shared.contacts.map((c) => ({
              value: c.id,
              label: c.name,
            })),
          }}
          extra={[
            {
              param: "commStatus",
              label: "Communication status",
              options: options.statuses
                .filter((s) => !s.isArchived)
                .map((s) => ({ value: s.id, label: s.label })),
              value: own.status,
            },
            {
              param: "channel",
              label: "Channel",
              options: options.channels
                .filter((c) => !c.isArchived)
                .map((c) => ({ value: c.id, label: c.label })),
              value: own.channel,
            },
          ]}
          custom={{ defs, value: customFilters, members }}
        />
      </div>

      <Panel className="mt-4" aria-labelledby="results">
        <h2 id="results" className="sr-only">
          Communications log
        </h2>
        <CommunicationTable
          rows={list.rows}
          total={list.total}
          statuses={options.statuses}
          channels={options.channels}
          query={query}
          page={own.page}
          filtered={filtered}
        />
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
