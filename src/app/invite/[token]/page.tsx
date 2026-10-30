import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  AuthShell,
  PageLoading,
  buttonClass,
} from "@/components/auth/auth-shell";
import {
  INVITE_EXPIRED_MESSAGE,
  INVITE_INVALID_MESSAGE,
  INVITE_USED_MESSAGE,
} from "@/lib/auth-messages";
import { acceptInvitation } from "@/server/actions/auth";
import { inspectInvitation } from "@/server/invitations/redeem";

export const metadata: Metadata = {
  title: "Accept your invitation · SGA Platform",
  robots: { index: false },
};

// Opening the link only reads the invitation. Accepting needs a click (a POST), so email
// scanners that prefetch links can't use up a person's invitation.
async function InvitePageContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const state = await inspectInvitation(token);

  if (state === "ok") {
    return (
      <AuthShell title="You're invited">
        <p className="text-body text-ink-muted">
          Accept your invitation to join the Johns Hopkins SGA Platform.
          You&apos;ll confirm your name next.
        </p>
        <form action={acceptInvitation}>
          <input type="hidden" name="token" value={token} />
          <button type="submit" className={buttonClass}>
            Accept invitation
          </button>
        </form>
      </AuthShell>
    );
  }

  const message =
    state === "expired"
      ? INVITE_EXPIRED_MESSAGE
      : state === "used"
        ? INVITE_USED_MESSAGE
        : INVITE_INVALID_MESSAGE;
  return (
    <AuthShell title="Invitation unavailable">
      <p role="alert" className="text-body text-ink">
        {message}
      </p>
      <Link href="/sign-in" className="text-body text-ink-link underline">
        Go to sign in
      </Link>
    </AuthShell>
  );
}

export default function InvitePage(props: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading />}>
      <InvitePageContent params={props.params} />
    </Suspense>
  );
}
