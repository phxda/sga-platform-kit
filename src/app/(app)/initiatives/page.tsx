import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getMyAccess } from "@/server/queries/members";

export const metadata: Metadata = { title: "Initiatives · SGA Platform" };

async function Content() {
  await connection();
  const access = await getMyAccess();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-title font-extrabold">Initiatives</h1>
        {can(access, "create_initiative") && (
          <Link href="/initiatives/new" className={buttonClass("primary")}>
            New initiative
          </Link>
        )}
      </div>
      <Panel className="mt-5">
        <EmptyState title="Nothing here yet">
          The central database of SGA initiatives will appear here.
        </EmptyState>
      </Panel>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
