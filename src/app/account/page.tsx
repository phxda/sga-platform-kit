import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  buttonClass,
  PageLoading,
  secondaryButtonClass,
} from "@/components/auth/auth-shell";
import { can, TIER_LABELS, type Tier } from "@/lib/permissions";
import { signOut } from "@/server/actions/auth";
import {
  getCurrentMember,
  getMemberPositions,
  getMyAccess,
} from "@/server/queries/members";

export const metadata: Metadata = { title: "Your account · SGA Platform" };

// A placeholder landing page until the app shell (task 2.3): who you are and what you can do.
async function AccountPageContent() {
  await connection();
  const member = await getCurrentMember();
  if (!member || member.status !== "active") redirect("/sign-in");
  if (!member.profile_confirmed_at) redirect("/welcome");

  const [access, positions] = await Promise.all([
    getMyAccess(),
    getMemberPositions(member.id),
  ]);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-12">
      <header>
        <h1 className="font-display text-title font-extrabold">
          {member.display_name}
        </h1>
        <p className="text-body text-ink-muted">{member.email}</p>
      </header>

      <section aria-labelledby="positions-heading">
        <h2
          id="positions-heading"
          className="font-display text-section font-bold"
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
        <h2 id="access-heading" className="font-display text-section font-bold">
          Your access
        </h2>
        <p data-testid="tiers" className="mt-2">
          {access.tiers.map((t) => TIER_LABELS[t as Tier]).join(", ") || "None"}
        </p>
        <p
          className="mt-1 text-table text-ink-muted"
          data-testid="capabilities"
        >
          {access.capabilities.join(", ")}
        </p>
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
    </main>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <AccountPageContent />
    </Suspense>
  );
}
