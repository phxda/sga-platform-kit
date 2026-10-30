import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageLoading } from "@/components/auth/auth-shell";
import { MembersManager } from "@/components/members/members-manager";
import {
  getInviteOptions,
  getMyAccess,
  listInvitations,
  listMembers,
} from "@/server/queries/members";

export const metadata: Metadata = { title: "Members · SGA Platform" };

// The full Settings area arrives in task 8.1; this is the invitation and account slice.
async function MembersSettingsPageContent() {
  await connection();
  const access = await getMyAccess();
  if (access.memberId === null) redirect("/sign-in");

  // The Settings layout already refused anyone without "administer".

  const [options, invitations, members] = await Promise.all([
    getInviteOptions(),
    listInvitations(),
    listMembers(),
  ]);

  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="font-display text-title font-extrabold">Members</h1>
        <Link href="/account" className="text-ink-link underline">
          Your account
        </Link>
      </header>
      <MembersManager
        options={options}
        invitations={invitations}
        members={members}
        currentMemberId={access.memberId}
      />
    </div>
  );
}

export default function MembersSettingsPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <MembersSettingsPageContent />
    </Suspense>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
