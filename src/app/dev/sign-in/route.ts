import { NextResponse, type NextRequest } from "next/server";
import { devSignInAllowed, isDemoEmail } from "@/lib/demo";
import { createClient } from "@/lib/supabase/server";
import { startSessionForEmail } from "@/server/invitations/session";

// Dev-only shortcut: /dev/sign-in?email=<demo user>&next=/account signs in a seeded demo
// user so tests can act as any tier. It exists only when APP_ENV is "local" (checked on
// every request); anywhere else it answers 404 as if the route did not exist.
export async function GET(request: NextRequest) {
  if (!devSignInAllowed(process.env)) {
    return new NextResponse(null, { status: 404 });
  }
  const email = (request.nextUrl.searchParams.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!isDemoEmail(email)) {
    return NextResponse.json(
      { error: "Only demo users can sign in this way." },
      { status: 403 },
    );
  }

  const supabase = await createClient();
  const { data: check } = await supabase.rpc("sign_in_check", {
    p_email: email,
  });
  if (check !== "ok") {
    return NextResponse.json(
      { error: `Demo user is not an active member (${check}).` },
      { status: 403 },
    );
  }
  if (!(await startSessionForEmail(email))) {
    return NextResponse.json(
      { error: "Could not start a session." },
      { status: 500 },
    );
  }

  const next = request.nextUrl.searchParams.get("next") ?? "/account";
  // Same-origin paths only.
  const target =
    next.startsWith("/") && !next.startsWith("//") ? next : "/account";
  return NextResponse.redirect(new URL(target, request.url));
}
