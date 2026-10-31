import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DecisionForm } from "@/components/decisions/decision-form";
import { AccessDenied } from "@/components/shell/access-denied";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getDecision } from "@/server/queries/decisions";
import { getMyAccess } from "@/server/queries/members";

export const metadata: Metadata = { title: "Edit decision · SGA Platform" };

async function Content({ params }: { params: Promise<{ ref: string }> }) {
  await connection();
  const { ref } = await params;
  const [access, d] = await Promise.all([
    getMyAccess(),
    getDecision(ref.toUpperCase()),
  ]);
  if (!d) notFound();
  const allowed =
    can(access, "edit_any_record") ||
    (can(access, "log_records") && d.createdBy === access.memberId);
  if (!allowed) return <AccessDenied />;
  return (
    <>
      <Link href={`/decisions/${d.ref}`} className="text-ink-link underline">
        Back to {d.ref}
      </Link>
      <h1 className="mt-2 font-display text-title font-extrabold">
        Edit decision
      </h1>
      <Panel className="mt-5 max-w-2xl p-4 sm:p-5">
        <DecisionForm record={d} />
      </Panel>
    </>
  );
}

export default function Page(props: { params: Promise<{ ref: string }> }) {
  return (
    <Suspense fallback={null}>
      <Content params={props.params} />
    </Suspense>
  );
}
