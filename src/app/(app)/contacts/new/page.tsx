import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { ContactForm } from "@/components/directory/contact-form";
import { AccessDenied } from "@/components/shell/access-denied";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { getDirectoryOptions } from "@/server/queries/directory";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Add contact · SGA Platform" };

async function Content() {
  await connection();
  const access = await getMyAccess();
  if (!can(access, "log_records")) return <AccessDenied />;
  const [defs, members, options] = await Promise.all([
    getCustomFieldDefs("contact"),
    getMemberDirectory(),
    getDirectoryOptions(),
  ]);
  return (
    <>
      <Breadcrumb
        items={[
          { label: "Contacts and Departments", href: "/contacts" },
          { label: "Add contact" },
        ]}
      />
      <h1 className="font-display text-title font-semibold">Add contact</h1>
      <Panel className="mt-5 max-w-2xl p-4 sm:p-5">
        <ContactForm
          defs={defs}
          members={members}
          departments={options.departments}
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
