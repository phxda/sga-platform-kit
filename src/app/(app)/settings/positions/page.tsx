import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { PositionsManager } from "@/components/settings/positions-manager";
import { listPositions } from "@/server/queries/settings";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Positions · SGA Platform" };

async function Content() {
  await connection();
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <h1 className="font-display text-title font-semibold">Positions</h1>
      <PositionsManager positions={await listPositions()} />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Content />
    </Suspense>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
