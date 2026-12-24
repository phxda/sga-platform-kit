import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { InitiativeForm } from "@/components/initiatives/initiative-form";
import { AccessDenied } from "@/components/shell/access-denied";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { getInitiativeFormOptions } from "@/server/queries/initiatives";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "New initiative · SGA Platform" };

async function Content() {
  await connection();
  const access = await getMyAccess();
  // Senators, Committee Leads and Leadership create initiatives (D2).
  if (!can(access, "create_initiative") || !access.memberId)
    return <AccessDenied />;
  const [options, defs, members] = await Promise.all([
    getInitiativeFormOptions(),
    getCustomFieldDefs("initiative"),
    getMemberDirectory(),
  ]);
  return (
    <>
      <Breadcrumb
        items={[
          { label: "Initiatives", href: "/initiatives" },
          { label: "New initiative" },
        ]}
      />
      <h1 className="font-display text-title font-semibold">New initiative</h1>
      <Panel className="mt-5 max-w-2xl p-4 sm:p-5">
        <InitiativeForm
          mode="create"
          options={options}
          defs={defs}
          members={members}
          meId={access.memberId}
          canChangeOriginator={can(access, "edit_any_initiative")}
        />
      </Panel>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Content />
    </Suspense>
  );
}
