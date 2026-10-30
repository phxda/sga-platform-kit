import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { getCommitteePage } from "@/server/queries/people";

export const metadata: Metadata = { title: "Committee · SGA Platform" };

const ROLE_LABEL = { chair: "Chair", vice_chair: "Vice Chair" } as const;

async function CommitteeContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const parsed = z.guid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const page = await getCommitteePage(parsed.data);
  if (!page) notFound();
  const { committee, members } = page;
  return (
    <>
      <Link href="/committees" className="text-ink-link underline">
        All committees
      </Link>
      <h1 className="mt-2 font-display text-title font-extrabold">
        {committee.name}
      </h1>
      {committee.description ? (
        <p className="mt-2 text-ink-muted">{committee.description}</p>
      ) : null}
      <Panel className="mt-5" aria-labelledby="committee-members">
        <h2 id="committee-members" className="px-4 pt-3 font-bold">
          Members
        </h2>
        {members.length === 0 ? (
          <EmptyState title="No members yet">
            Members assigned to this committee will appear here.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {members.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <Link
                  href={`/members/${m.id}`}
                  className="text-ink-link underline"
                >
                  {m.name}
                </Link>
                {m.role ? (
                  <span
                    data-testid="committee-role"
                    className="rounded-full border border-line px-2 text-table font-bold"
                  >
                    {ROLE_LABEL[m.role]}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

export default function Page(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <CommitteeContent params={props.params} />
    </Suspense>
  );
}
