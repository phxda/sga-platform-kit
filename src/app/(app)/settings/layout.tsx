import type { ReactNode } from "react";
import { AccessDenied } from "@/components/shell/access-denied";
import { canOpenTab } from "@/server/guard";

export default async function SettingsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (await canOpenTab("settings")) ? children : <AccessDenied />;
}
