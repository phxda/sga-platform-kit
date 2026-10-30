import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Starts a cookie session for an existing Auth user without sending an email: the Auth admin
 * API mints a one-time magic-link token, which the cookie-bound server client verifies.
 * Callers must have already decided the person may sign in (a valid invitation, or the
 * local-only demo shortcut).
 */
export async function startSessionForEmail(email: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) return false;

  const supabase = await createClient();
  const { error: verifyError } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: tokenHash,
  });
  return !verifyError;
}
