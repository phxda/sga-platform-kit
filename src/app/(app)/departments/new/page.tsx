import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { DepartmentForm } from "@/components/directory/contact-form";
import { AccessDenied } from "@/components/shell/access-denied";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { getDirectoryOptions } from "@/server/queries/directory";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";

export const metadata: Metadata = { title: "Add department · SGA Platform" };

async function Content() {
  await connection();
  const access = await getMyAccess();
  if (!can(access, "log_records")) return <AccessDenied />;
  const [defs, members, options] = await Promise.all([
    getCustomFieldDefs("department"),
    getMemberDirectory(),
    getDirectoryOptions(),
  ]);
  return (
    <>
      <Link
        href="/contacts?view=organizations"
        className="text-ink-link underline"
      >
        Contacts and Departments
      </Link>
      <h1 className="mt-2 font-display text-title font-extrabold">
        Add department
      </h1>
      <Panel className="mt-5 max-w-2xl p-4 sm:p-5">
        <DepartmentForm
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
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
