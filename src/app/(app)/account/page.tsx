import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  buttonClass,
  secondaryButtonClass,
} from "@/components/auth/auth-shell";
import { ListSkeleton } from "@/components/ui/page-skeleton";
import { EmailPreferences } from "@/components/notifications/email-preferences";
import {
  CAPABILITY_LABELS,
  can,
  TIER_LABELS,
  type Capability,
  type Tier,
} from "@/lib/permissions";
import { signOut } from "@/server/actions/auth";
import {
  getCurrentMember,
  getMemberPositions,
  getMyAccess,
} from "@/server/queries/members";
import { getMyEmailPreferences } from "@/server/queries/notifications";

export const metadata: Metadata = { title: "Profile · SGA Platform" };

// Profile: who you are and what you can do. The shell around it comes from the (app) layout.
async function AccountPageContent() {
  await connection();
  const member = await getCurrentMember();
  if (!member || member.status !== "active") redirect("/auth/deactivated");
  if (!member.profile_confirmed_at) redirect("/welcome");

  const [access, positions, preferences] = await Promise.all([
    getMyAccess(),
    getMemberPositions(member.id),
    getMyEmailPreferences(),
  ]);

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <header>
        <h1 className="font-display text-title font-semibold">
          {member.display_name}
        </h1>
        <p className="text-body text-ink-muted">{member.email}</p>
      </header>

      <section aria-labelledby="positions-heading">
        <h2
          id="positions-heading"
          className="font-display text-section font-semibold"
        >
          Your positions
        </h2>
        <ul data-testid="positions" className="mt-2 list-disc pl-5">
          {positions.map((p) => (
            <li key={p.id}>{p.label}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="access-heading">
        <h2
          id="access-heading"
          className="font-display text-section font-semibold"
        >
          Your access
        </h2>
        <p data-testid="tiers" className="mt-2">
          {access.tiers.map((t) => TIER_LABELS[t as Tier]).join(", ") || "None"}
        </p>
        <ul
          className="mt-2 list-disc pl-5 text-table text-ink-muted"
          data-testid="capabilities"
        >
          {access.capabilities.map((capability) => (
            <li key={capability} data-capability={capability}>
              {CAPABILITY_LABELS[capability as Capability] ?? capability}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="notifications-heading">
        <h2
          id="notifications-heading"
          className="font-display text-section font-semibold"
        >
          Email notifications
        </h2>
        <EmailPreferences initial={preferences} />
      </section>

      <div className="flex flex-wrap gap-3">
        {can(access, "administer") && (
          <Link href="/settings/members" className={buttonClass}>
            Manage members
          </Link>
        )}
        <form action={signOut}>
          <button type="submit" className={secondaryButtonClass}>
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <AccountPageContent />
    </Suspense>
  );
}
