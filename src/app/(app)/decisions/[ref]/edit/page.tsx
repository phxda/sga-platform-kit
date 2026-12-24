import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DecisionForm } from "@/components/decisions/decision-form";
import { AccessDenied } from "@/components/shell/access-denied";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getDecision } from "@/server/queries/decisions";
import { getMyAccess } from "@/server/queries/members";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { ListSkeleton } from "@/components/ui/page-skeleton";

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
      <Breadcrumb
        items={[
          { label: "Decisions", href: "/decisions" },
          { label: d.ref, href: `/decisions/${d.ref}` },
          { label: "Edit" },
        ]}
      />
      <h1 className="font-display text-title font-semibold">Edit decision</h1>
      <Panel className="mt-5 max-w-2xl p-4 sm:p-5">
        <DecisionForm record={d} />
      </Panel>
    </>
  );
}

export default function Page(props: { params: Promise<{ ref: string }> }) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Content params={props.params} />
    </Suspense>
  );
}
