import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AccessDenied } from "@/components/shell/access-denied";
import { canOpenTab } from "@/server/guard";

async function Guard({ children }: { children: ReactNode }) {
  // The session check reads the clock; wait for a request so it is never prerendered.
  await connection();
  return (await canOpenTab("settings")) ? children : <AccessDenied />;
}

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Guard>{children}</Guard>
    </Suspense>
  );
}
