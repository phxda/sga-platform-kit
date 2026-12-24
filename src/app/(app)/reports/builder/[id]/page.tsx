import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { BuilderPage } from "@/components/report-builder/builder-page";
import { BUILDER_PATH, ReportTabs } from "@/components/reports/report-tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { getSavedReport } from "@/server/queries/report-builder";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = {
  title: "Saved report · Reports and Analytics · SGA Platform",
};

async function SavedReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const saved = z.guid().safeParse(id).success
    ? await getSavedReport(id)
    : null;
  if (!saved)
    return (
      <div className="flex max-w-[90rem] flex-col gap-5">
        <h1 className="font-display text-title font-semibold text-ink">
          Reports and Analytics
        </h1>
        <ReportTabs current="custom" />
        <Panel>
          <EmptyState
            title="That saved report was not found"
            action={
              <Link
                href={BUILDER_PATH}
                className="rounded-control font-semibold text-ink-link hover:underline"
              >
                Build a new report
              </Link>
            }
          >
            It may have been deleted by the person who saved it.
          </EmptyState>
        </Panel>
      </div>
    );
  return <BuilderPage saved={saved} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <SavedReportPage params={params} />
    </Suspense>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
