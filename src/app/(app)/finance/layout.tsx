import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AccessDenied } from "@/components/shell/access-denied";
import { canOpenTab } from "@/server/guard";
import { ListSkeleton } from "@/components/ui/page-skeleton";

async function Guard({ children }: { children: ReactNode }) {
  // The session check reads the clock; wait for a request so it is never prerendered.
  await connection();
  return (await canOpenTab("finance")) ? children : <AccessDenied />;
}

export default function FinanceLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Guard>{children}</Guard>
    </Suspense>
  );
}
