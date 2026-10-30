// The sentences people see around sign-in and invitations. Kept in one place so the
// wording is exact everywhere (task 1.4, D5).

/** Exactly as the task specifies. */
export const NOT_INVITED_MESSAGE =
  "This email doesn't have an invitation. Ask an SGA administrator to invite you.";

export const DEACTIVATED_MESSAGE =
  "This account has been deactivated. Ask an SGA administrator if you think that's a mistake.";

export const INVITATION_PENDING_MESSAGE =
  "You have an invitation that hasn't been accepted yet. Open the link in your invitation email, or ask an SGA administrator to resend it.";

export const SIGN_IN_SENT_MESSAGE =
  "Check your email for a sign-in link. It works once and expires soon.";

export const INVITE_INVALID_MESSAGE =
  "This invitation is no longer valid. Ask an SGA administrator to invite you.";

export const INVITE_EXPIRED_MESSAGE =
  "This invitation has expired. Ask an SGA administrator to resend it.";

export const INVITE_USED_MESSAGE =
  "This invitation has already been used. Sign in with your email instead.";

export const SIGN_IN_LINK_FAILED_MESSAGE =
  "That sign-in link didn't work. It may have expired or been used already. Request a new one.";

export type SignInCheck =
  "ok" | "not_invited" | "invitation_pending" | "deactivated";

export function messageForSignInCheck(check: SignInCheck): string | null {
  switch (check) {
    case "not_invited":
      return NOT_INVITED_MESSAGE;
    case "invitation_pending":
      return INVITATION_PENDING_MESSAGE;
    case "deactivated":
      return DEACTIVATED_MESSAGE;
    case "ok":
      return null;
  }
}
