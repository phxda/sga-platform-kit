import {
  isAuthRetryableFetchError,
  type SupabaseClient,
} from "@supabase/supabase-js";

/**
 * The signed-in caller's verified token claims, or null when signed out. Throws when the Auth
 * service can't be reached: an outage must not look like a signed-out visitor.
 */
export async function getVerifiedClaims(
  supabase: Pick<SupabaseClient, "auth">,
) {
  const { data, error } = await supabase.auth.getClaims();
  if (isAuthRetryableFetchError(error)) throw error;
  return data?.claims ?? null;
}
