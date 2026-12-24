import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AccessDenied } from "@/components/shell/access-denied";
import { SettingsNav } from "@/components/settings/settings-nav";
import { canOpenTab } from "@/server/guard";
import { ListSkeleton } from "@/components/ui/page-skeleton";

async function Guard({ children }: { children: ReactNode }) {
  // The session check reads the clock; wait for a request so it is never prerendered.
  await connection();
  if (!(await canOpenTab("settings"))) return <AccessDenied />;
  return (
    <>
      <SettingsNav />
      {children}
    </>
  );
}

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Guard>{children}</Guard>
    </Suspense>
  );
}
