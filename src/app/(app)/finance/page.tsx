import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { SearchBox } from "@/components/communications/search-box";
import { csvHref, ExportLink } from "@/components/exports/export-link";
import { FinanceFilters } from "@/components/finance/finance-filters";
import { FinanceTable } from "@/components/finance/finance-table";
import { NewFinanceRequestButton } from "@/components/finance/new-request";
import { Panel } from "@/components/ui/panel";
import { parseFinanceColumns } from "@/lib/finance";
import { parseFinanceListParams } from "@/lib/schemas/finance";
import { getMyAccess } from "@/server/queries/members";
import { ListSkeleton } from "@/components/ui/page-skeleton";
import {
  listFinanceContactOptions,
  listFinanceRequests,
  listFinanceStatuses,
} from "@/server/queries/finance";

export const metadata: Metadata = { title: "Finance · SGA Platform" };

type SearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? "";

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
  const query = parseFinanceListParams(params);
  const [access, list, statuses, contacts] = await Promise.all([
    getMyAccess(),
    listFinanceRequests(query),
    listFinanceStatuses({ includeArchived: true }),
    listFinanceContactOptions(),
  ]);
  const filtered =
    query.q !== "" ||
    query.statusIds.length > 0 ||
    query.contactId !== null ||
    query.rso !== "" ||
    query.overdue ||
    query.minAmount !== null ||
    query.maxAmount !== null ||
    query.includeArchived;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-title font-semibold">Finance</h1>
        <div className="flex flex-wrap items-center gap-2">
          <ExportLink
            href={csvHref("finance", queryOf(params))}
            data-testid="export-csv"
          />
          <NewFinanceRequestButton contacts={contacts} me={access.memberId} />
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <SearchBox
          query={queryOf(params)}
          value={query.q}
          label="Search finance requests"
          placeholder="Search ID, title, RSO or invoice"
        />
        <FinanceFilters
          query={queryOf(params)}
          statuses={statuses.map((s) => ({ value: s.id, label: s.label }))}
          contacts={contacts.map((c) => ({ value: c.id, label: c.name }))}
          value={{
            statusIds: query.statusIds,
            contactId: query.contactId,
            overdue: query.overdue,
            includeArchived: query.includeArchived,
            min: first(params.min),
            max: first(params.max),
            rso: query.rso,
          }}
        />
      </div>

      <Panel className="mt-4" aria-labelledby="results">
        <h2 id="results" className="sr-only">
          Finance requests
        </h2>
        <FinanceTable
          rows={list.rows}
          total={list.total}
          page={list.page}
          pageSize={list.pageSize}
          query={queryOf(params)}
          columns={parseFinanceColumns(params)}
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

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
