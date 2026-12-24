import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// The sign-in email links here with a one-time token hash (supabase/templates/magic_link.html).
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  if (!tokenHash || type !== "magiclink") {
    return NextResponse.redirect(new URL("/sign-in?error=link", request.url));
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: tokenHash,
  });
  if (error) {
    return NextResponse.redirect(new URL("/sign-in?error=link", request.url));
  }
  // The app layout signs out anyone who isn't an active member on the next request.
  return NextResponse.redirect(new URL("/account", request.url));
}
