import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell, PageLoading } from "@/components/auth/auth-shell";
import { ProfileForm } from "@/components/auth/profile-form";
import { getCurrentMember } from "@/server/queries/members";

export const metadata: Metadata = { title: "Welcome · SGA Platform" };

async function WelcomePageContent() {
  await connection();
  const member = await getCurrentMember();
  if (!member || member.status !== "active") redirect("/auth/deactivated");
  if (member.profile_confirmed_at) redirect("/account");
  return (
    <AuthShell title="Welcome to the SGA Platform">
      <p className="text-body text-ink-muted">
        Confirm how your name appears. You can add a preferred name if you go by
        something else.
      </p>
      <ProfileForm
        fullName={member.full_name ?? ""}
        preferredName={member.preferred_name ?? ""}
      />
    </AuthShell>
  );
}

export default function WelcomePage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <WelcomePageContent />
    </Suspense>
  );
}
