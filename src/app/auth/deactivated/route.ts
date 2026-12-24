import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getMyAccess } from "@/server/queries/members";

// Ends the session of someone who is no longer an active member. Pages send them here because
// Server Components can't clear cookies. An active member, or an outage (getMyAccess throws),
// never loses the session.
export async function GET(request: NextRequest) {
  const to = (path: string) =>
    NextResponse.redirect(new URL(path, request.url));
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return to("/sign-in");
  if ((await getMyAccess()).memberId) return to("/");
  await supabase.auth.signOut();
  return to("/sign-in?error=deactivated");
}
