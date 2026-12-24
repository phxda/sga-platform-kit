import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InitiativeForm } from "@/components/initiatives/initiative-form";
import { AccessDenied } from "@/components/shell/access-denied";
import { Panel } from "@/components/ui/panel";
import { can, canEditInitiative } from "@/lib/permissions";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import {
  getInitiativeFormOptions,
  getInitiativeRecord,
} from "@/server/queries/initiatives";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Edit initiative · SGA Platform" };

async function Content({ params }: { params: Promise<{ ref: string }> }) {
  await connection();
  const { ref } = await params;
  const access = await getMyAccess();
  const record = await getInitiativeRecord(ref.toUpperCase());
  if (!record) notFound();
  const owners = (kind: "member" | "committee") =>
    record.owners.filter((o) => o.kind === kind).map((o) => o.id);
  if (
    !access.memberId ||
    !canEditInitiative(access, {
      originatingMemberId: record.originatingMemberId,
      memberOwnerIds: owners("member"),
      committeeOwnerIds: owners("committee"),
      committeeIds: record.committeeIds,
    })
  )
    return <AccessDenied />;
  const [options, defs, members] = await Promise.all([
    getInitiativeFormOptions(record),
    getCustomFieldDefs("initiative"),
    getMemberDirectory(),
  ]);
  return (
    <>
      <Breadcrumb
        items={[
          { label: "Initiatives", href: "/initiatives" },
          { label: record.ref, href: `/initiatives/${record.ref}` },
          { label: "Edit" },
        ]}
      />
      <h1 className="font-display text-title font-semibold">
        Edit {record.title}
      </h1>
      <Panel className="mt-5 max-w-2xl p-4 sm:p-5">
        <InitiativeForm
          mode="update"
          options={options}
          defs={defs}
          members={members}
          meId={access.memberId}
          canChangeOriginator={can(access, "edit_any_initiative")}
          record={record}
        />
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
