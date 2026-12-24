import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { csvHref, ExportLink } from "@/components/exports/export-link";
import { CommitteeIndex } from "@/components/committees/committee-index";
import { committeeLanding } from "@/lib/committees";
import { getCommitteeIndex } from "@/server/queries/committees";
import { getMyAccess } from "@/server/queries/members";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Committees · SGA Platform" };

type SearchParams = Record<string, string | string[] | undefined>;

async function Committees({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await connection();
  const params = await searchParams;
  const access = await getMyAccess();
  // A Committee Lead of exactly one committee lands on it; `?all=1` shows the index anyway.
  const { redirectTo, ledIds } = committeeLanding(access, params.all === "1");
  if (redirectTo) redirect(redirectTo);
  const rows = await getCommitteeIndex();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-title font-semibold">Committees</h1>
        <ExportLink href={csvHref("committees", "")} />
      </div>
      <p className="mt-2">
        <Link href="/members" className="text-ink-link underline">
          All members
        </Link>
      </p>
      <CommitteeIndex rows={rows} ledIds={ledIds} />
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
      <Committees searchParams={searchParams} />
    </Suspense>
  );
}
