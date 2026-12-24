import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { UploadMinutes } from "@/components/minutes/upload-minutes";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getMyAccess } from "@/server/queries/members";
import { getMinutesUploadData } from "@/server/queries/minutes";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Upload minutes · SGA Platform" };

async function Content({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const access = await getMyAccess();
  const { committee } = await searchParams;
  const committeeId = Array.isArray(committee) ? committee[0] : committee;
  const allowed = can(access, "log_records");
  const data = allowed ? await getMinutesUploadData() : null;
  return (
    <>
      <Breadcrumb
        items={[
          { label: "All committees", href: "/committees?all=1" },
          { label: "Upload minutes" },
        ]}
      />
      <h1 className="font-display text-title font-semibold">Upload minutes</h1>
      <p className="mt-2 max-w-[68ch] text-ink-muted">
        Find the action items in a committee&apos;s minutes. You review each one
        before anything is created.
      </p>
      <Panel className="mt-5 max-w-2xl">
        {data ? (
          <div className="px-4 py-4 sm:px-5">
            <UploadMinutes data={data} defaultCommitteeId={committeeId} />
          </div>
        ) : (
          <EmptyState title="You can't upload minutes">
            Uploading minutes needs permission to log records. Ask SGA
            leadership if you should have it.
          </EmptyState>
        )}
      </Panel>
    </>
  );
}

export default function Page(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}
