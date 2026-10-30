import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { PageLoading } from "@/components/auth/auth-shell";
import { AppShell } from "@/components/shell/app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { TIER_LABELS, TIERS } from "@/lib/permissions";
import { visibleTabs } from "@/lib/nav";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMember, getMyAccess } from "@/server/queries/members";

async function Shell({ children }: { children: ReactNode }) {
  await connection();
  const member = await getCurrentMember();
  if (!member || member.status !== "active") redirect("/sign-in");
  if (!member.profile_confirmed_at) redirect("/welcome");

  const access = await getMyAccess();
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);

  // The highest tier is the member's role line in the account menu.
  const top = [...TIERS].reverse().find((tier) => access.tiers.includes(tier));

  return (
    <ToastProvider>
      <AppShell
        tabs={visibleTabs(access).map(({ key, label, href, shortcut }) => ({
          key,
          label,
          href,
          shortcut,
        }))}
        user={{
          name: member.display_name,
          role: top ? TIER_LABELS[top] : "",
        }}
        unreadNotifications={count ?? 0}
        canCreateInitiative={access.capabilities.includes("create_initiative")}
        canLogCommunication={access.capabilities.includes("log_records")}
        canCreate={
          access.capabilities.includes("create_initiative") ||
          access.capabilities.includes("log_records")
        }
      >
        {children}
      </AppShell>
    </ToastProvider>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
