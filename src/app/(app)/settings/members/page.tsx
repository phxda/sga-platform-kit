import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MembersManager } from "@/components/members/members-manager";
import { MemberAssignments } from "@/components/settings/member-assignments";
import { listAssignments, listPositions } from "@/server/queries/settings";
import { ListSkeleton } from "@/components/ui/page-skeleton";
import {
  getInviteOptions,
  getMyAccess,
  listInvitations,
  listMembers,
} from "@/server/queries/members";

export const metadata: Metadata = { title: "Members · SGA Platform" };

async function MembersSettingsPageContent() {
  await connection();
  const access = await getMyAccess();
  if (access.memberId === null) redirect("/auth/deactivated");

  // The Settings layout already refused anyone without "administer".

  const [options, invitations, members, assignments, allPositions] =
    await Promise.all([
      getInviteOptions(),
      listInvitations(),
      listMembers(),
      listAssignments(),
      listPositions(),
    ]);

  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="font-display text-title font-semibold">Members</h1>
        <Link
          href="/account"
          className="text-table text-ink-link hover:underline"
        >
          Your account
        </Link>
      </header>
      <MembersManager
        options={options}
        invitations={invitations}
        members={members}
        currentMemberId={access.memberId}
      />
      <MemberAssignments
        members={members}
        assignments={assignments}
        positions={allPositions.filter((p) => !p.is_archived)}
        committees={options.committees}
      />
    </div>
  );
}

export default function MembersSettingsPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <MembersSettingsPageContent />
    </Suspense>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
