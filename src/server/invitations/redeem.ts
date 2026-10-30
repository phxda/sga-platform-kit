import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken } from "./token";
import { startSessionForEmail } from "./session";

export type InvitationState = "ok" | "invalid" | "expired" | "used";

/** Reads the state of an invitation link without changing anything. */
export async function inspectInvitation(
  token: string,
): Promise<InvitationState> {
  const admin = createAdminClient();
  const { data } = await admin.rpc("lookup_invitation", {
    p_token_hash: hashToken(token),
  });
  const row = data?.[0];
  if (!row) return "invalid";
  return row.state as InvitationState;
}

/**
 * Accepts an invitation (ARCHITECTURE.md section 4, step 3): ensure an Auth user for the
 * email, activate the member and mark the invitation accepted in one transaction, then
 * create the session. The 14-day validity belongs to our token, not Supabase's.
 */
export async function redeemInvitation(
  token: string,
): Promise<InvitationState> {
  const admin = createAdminClient();
  const tokenHash = hashToken(token);

  const { data } = await admin.rpc("lookup_invitation", {
    p_token_hash: tokenHash,
  });
  const row = data?.[0];
  if (!row) return "invalid";
  if (row.state !== "ok") return row.state as InvitationState;

  let userId = row.auth_user_id;
  if (!userId) {
    const { data: created, error } = await admin.auth.admin.createUser({
      email: row.email,
      email_confirm: true,
    });
    if (error || !created.user) return "invalid";
    userId = created.user.id;
  }

  const { data: accepted } = await admin.rpc("accept_invitation", {
    p_token_hash: tokenHash,
    p_user_id: userId,
  });
  if (!accepted) return "invalid";

  const signedIn = await startSessionForEmail(row.email);
  return signedIn ? "ok" : "invalid";
}
