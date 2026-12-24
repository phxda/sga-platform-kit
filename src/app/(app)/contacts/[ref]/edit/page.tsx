import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContactForm } from "@/components/directory/contact-form";
import { AccessDenied } from "@/components/shell/access-denied";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import {
  getDirectoryOptions,
  getContactPage,
} from "@/server/queries/directory";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Edit contact · SGA Platform" };

async function Content({ params }: { params: Promise<{ ref: string }> }) {
  await connection();
  const { ref } = await params;
  const access = await getMyAccess();
  if (!can(access, "log_records")) return <AccessDenied />;
  const [page, defs, members, options] = await Promise.all([
    getContactPage(ref.toUpperCase()),
    getCustomFieldDefs("contact"),
    getMemberDirectory(),
    getDirectoryOptions(),
  ]);
  if (!page) notFound();
  const r = page.contact;
  return (
    <>
      <Breadcrumb
        items={[
          { label: "Contacts and Departments", href: "/contacts" },
          { label: r.ref, href: `/contacts/${r.ref}` },
          { label: "Edit" },
        ]}
      />
      <h1 className="font-display text-title font-semibold">
        Edit {r.full_name}
      </h1>
      <Panel className="mt-5 max-w-2xl p-4 sm:p-5">
        <ContactForm
          defs={defs}
          members={members}
          departments={options.departments}
          record={{
            id: r.id,
            ref: r.ref,
            fullName: r.full_name,
            title: r.title,
            departmentId: r.department_id,
            email: r.email,
            phone: r.phone,
            officeLocation: r.office_location,
            otherContactInfo: r.other_contact_info,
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
