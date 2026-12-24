import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DepartmentForm } from "@/components/directory/contact-form";
import { AccessDenied } from "@/components/shell/access-denied";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import {
  getDirectoryOptions,
  getDepartmentPage,
} from "@/server/queries/directory";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Edit department · SGA Platform" };

async function Content({ params }: { params: Promise<{ ref: string }> }) {
  await connection();
  const { ref } = await params;
  const access = await getMyAccess();
  if (!can(access, "log_records")) return <AccessDenied />;
  const [page, defs, members, options] = await Promise.all([
    getDepartmentPage(ref.toUpperCase()),
    getCustomFieldDefs("department"),
    getMemberDirectory(),
    getDirectoryOptions(),
  ]);
  if (!page) notFound();
  const r = page.department;
  return (
    <>
      <Breadcrumb
        items={[
          {
            label: "Contacts and Departments",
            href: "/contacts?view=organizations",
          },
          { label: r.ref, href: `/departments/${r.ref}` },
          { label: "Edit" },
        ]}
      />
      <h1 className="font-display text-title font-semibold">Edit {r.name}</h1>
      <Panel className="mt-5 max-w-2xl p-4 sm:p-5">
        <DepartmentForm
          defs={defs}
          members={members}
          departments={options.departments}
          record={{
            id: r.id,
            ref: r.ref,
            name: r.name,
            kind: r.kind,
            parentId: r.parent_id,
            description: r.description,
            website: r.website,
            email: r.email,
            phone: r.phone,
            location: r.location,
            subjectAreas: r.subject_areas,
            notes: r.notes,
            customFields: r.customFields,
          }}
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
