import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { DecisionForm } from "@/components/decisions/decision-form";
import { AccessDenied } from "@/components/shell/access-denied";
import { Panel } from "@/components/ui/panel";
import { can } from "@/lib/permissions";
import { getMyAccess } from "@/server/queries/members";

export const metadata: Metadata = { title: "Record decision · SGA Platform" };

async function Content() {
  await connection();
  const access = await getMyAccess();
  if (!can(access, "log_records")) return <AccessDenied />;
  return (
    <>
      <Link href="/decisions" className="text-ink-link underline">
        Decisions
      </Link>
      <h1 className="mt-2 font-display text-title font-extrabold">
        Record decision
      </h1>
      <Panel className="mt-5 max-w-2xl p-4 sm:p-5">
        <DecisionForm />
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
