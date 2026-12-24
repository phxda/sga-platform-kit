import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { csvHref, ExportLink } from "@/components/exports/export-link";
import { DecisionTable } from "@/components/decisions/decision-table";
import { buttonClass } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field-styles";
import { Panel } from "@/components/ui/panel";
import { cx } from "@/lib/cx";
import { can } from "@/lib/permissions";
import { listDecisions } from "@/server/queries/decisions";
import { getMyAccess } from "@/server/queries/members";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Decisions · SGA Platform" };

type SearchParams = Record<string, string | string[] | undefined>;

async function Decisions({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await connection();
  const raw = (await searchParams).q;
  const q = ((Array.isArray(raw) ? raw[0] : raw) ?? "").slice(0, 120);
  const [access, rows] = await Promise.all([getMyAccess(), listDecisions(q)]);
  const filtered = q.trim() !== "";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-title font-semibold">Decisions</h1>
        <div className="flex flex-wrap gap-2">
          <ExportLink
            href={csvHref("decisions", q ? `q=${encodeURIComponent(q)}` : "")}
          />
          {can(access, "log_records") && (
            <Link href="/decisions/new" className={buttonClass("primary")}>
              Record decision
            </Link>
          )}
        </div>
      </div>
      <p className="mt-1 max-w-[68ch] text-ink-muted">
        What SGA decided, when and by whom, linked to the initiatives,
        communications and documents behind it.
      </p>

      <form
        method="get"
        role="search"
        className="mt-4 flex flex-wrap items-end gap-3"
      >
        <label className="flex flex-col gap-1.5 text-table font-semibold">
          Search
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Title, ID or who decided"
            className={cx(inputClass, "h-10 w-full sm:w-72")}
          />
        </label>
        <button type="submit" className={buttonClass("secondary")}>
          Apply
        </button>
        {filtered && (
          <Link href="/decisions" className={buttonClass("quiet")}>
            Clear
          </Link>
        )}
      </form>

      <Panel
        className="relative mt-5 overflow-x-auto"
        aria-labelledby="results"
      >
        <h2 id="results" className="sr-only">
          Decisions
        </h2>
        <DecisionTable rows={rows} filtered={filtered} />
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
      <Decisions searchParams={searchParams} />
    </Suspense>
  );
}
