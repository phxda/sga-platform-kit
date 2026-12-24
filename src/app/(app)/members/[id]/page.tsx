import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { getMemberProfile } from "@/server/queries/people";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { RecordSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Member · SGA Platform" };

function Section({
  title,
  empty,
  children,
}: {
  title: string;
  empty: string;
  children: React.ReactNode[];
}) {
  return (
    <Panel className="mt-5">
      <PanelHeading
        aside={
          children.length > 0 ? (
            <span className="tabular-nums">{children.length}</span>
          ) : undefined
        }
      >
        {title}
      </PanelHeading>
      {children.length === 0 ? (
        <p className="px-4 py-3 text-table text-ink-muted sm:px-5">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">{children}</ul>
      )}
    </Panel>
  );
}

async function MemberContent({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const parsed = z.guid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const profile = await getMemberProfile(parsed.data);
  if (!profile) notFound();
  const { member, positions, liaisons, led, supported } = profile;
  const initiative = (i: { id: string; ref: string; title: string }) => (
    <li
      key={i.id}
      className="flex min-w-0 items-center gap-3 px-4 py-3 text-table sm:px-5"
    >
      <RecordRef id={i.ref} href={`/initiatives/${i.ref}`} />
      <Link
        href={`/initiatives/${i.ref}`}
        className="min-w-0 text-ink-link hover:underline"
      >
        {i.title}
      </Link>
    </li>
  );
  return (
    <>
      <Breadcrumb
        items={[
          { label: "Members", href: "/members" },
          { label: member.display_name },
        ]}
      />
      <h1 className="font-display text-title font-semibold">
        {member.display_name}
      </h1>
      <Section title="Positions" empty="No current positions.">
        {positions.map((p, n) => (
          <li key={n} className="px-4 py-3 text-table sm:px-5">
            {p.name}
            {p.committee ? (
              <>
                {", "}
                <Link
                  href={`/committees/${p.committee.id}`}
                  className="text-ink-link hover:underline"
                >
                  {p.committee.name}
                </Link>
              </>
            ) : null}
          </li>
        ))}
      </Section>
      <Section title="Liaison roles" empty="No liaison roles.">
        {liaisons.map((l) => (
          <li key={l.id} className="px-4 py-3 text-table sm:px-5">
            {l.role}: {l.target}
          </li>
        ))}
      </Section>
      <Section title="Initiatives led" empty="Leads no initiatives.">
        {led.map(initiative)}
      </Section>
      <Section title="Initiatives supported" empty="Supports no initiatives.">
        {supported.map(initiative)}
      </Section>
    </>
  );
}

export default function Page(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<RecordSkeleton />}>
      <MemberContent params={props.params} />
    </Suspense>
  );
}
