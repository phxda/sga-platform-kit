import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { PageLoading } from "@/components/auth/auth-shell";
import { AppShell } from "@/components/shell/app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { TIER_LABELS, TIERS } from "@/lib/permissions";
import { visibleTabs } from "@/lib/nav";
import { quickActionsFor } from "@/lib/quick-actions";
import { getLogoSrc } from "@/server/queries/settings";
import { getCurrentMember, getMyAccess } from "@/server/queries/members";
import { minutesOffered } from "@/server/queries/minutes";
import { getMyNotifications } from "@/server/queries/notifications";

async function Shell({ children }: { children: ReactNode }) {
  await connection();
  const [member, access, notifications, logoSrc, minutes] = await Promise.all([
    getCurrentMember(),
    getMyAccess(),
    getMyNotifications(),
    getLogoSrc(),
    minutesOffered(),
  ]);
  if (!member || member.status !== "active") redirect("/auth/deactivated");
  if (!member.profile_confirmed_at) redirect("/welcome");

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
          id: member.id,
          name: member.display_name,
          role: top ? TIER_LABELS[top] : "",
        }}
        unreadNotifications={notifications.unread}
        notifications={notifications.items}
        quickActions={quickActionsFor(access, { minutes })}
        logoSrc={logoSrc}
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
