import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { csvHref, ExportLink } from "@/components/exports/export-link";
import { Panel } from "@/components/ui/panel";
import { listActiveMemberIds } from "@/server/queries/people";
import { PanelSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Members · SGA Platform" };

async function Members() {
  await connection();
  const members = await listActiveMemberIds();
  return (
    <Panel className="mt-5">
      <ul className="divide-y divide-line">
        {members.map((m) => (
          <li key={m.id}>
            <Link
              href={`/members/${m.id}`}
              className="block px-4 py-3 text-ink-link underline"
            >
              {m.display_name}
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export default function Page() {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-title font-semibold">Members</h1>
        <ExportLink href={csvHref("members", "")} />
      </div>
      <Suspense fallback={<PanelSkeleton label="members" />}>
        <Members />
      </Suspense>
    </>
  );
}
