import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { listCommittees } from "@/server/queries/people";

export const metadata: Metadata = { title: "Committees · SGA Platform" };

async function Committees() {
  await connection();
  const committees = await listCommittees();
  return (
    <Panel className="mt-5">
      {committees.length === 0 ? (
        <EmptyState title="No committees yet">
          Committees will appear here once they are set up.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {committees.map((c) => (
            <li key={c.id}>
              <Link
                href={`/committees/${c.id}`}
                className="block px-4 py-3 text-ink-link underline"
              >
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export default function Page() {
  return (
    <>
      <h1 className="font-display text-title font-extrabold">Committees</h1>
      <p className="mt-2">
        <Link href="/members" className="text-ink-link underline">
          All members
        </Link>
      </p>
      <Suspense fallback={null}>
        <Committees />
      </Suspense>
    </>
  );
}
