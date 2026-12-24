import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";
import { getVerifiedClaims } from "@/lib/supabase/claims";

// Paths anyone can open. Everything else needs a signed-in visitor. /api/jobs routes
// are called by the scheduler and check their own bearer secret (CRON_SECRET). /api/calendar/<token> is the private ICS link: the
// token is the credential.
const PUBLIC_PREFIXES = [
  "/sign-in",
  "/invite",
  "/auth",
  "/api/jobs",
  "/api/calendar",
];
// /api/export/* (CSV, PDF, the end-of-term ZIP) is deliberately not public: each handler also
// checks for an active member (requireMember) and reads under that member's session.
// Developer-only pages. They are open only when APP_ENV is "local"; the pages and the
// sign-in shortcut also refuse to run elsewhere.
const LOCAL_ONLY_PREFIXES = ["/prototypes", "/dev"];

const matches = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

function isPublic(pathname: string): boolean {
  if (PUBLIC_PREFIXES.some((prefix) => matches(pathname, prefix))) return true;
  return (
    process.env.APP_ENV === "local" &&
    LOCAL_ONLY_PREFIXES.some((prefix) => matches(pathname, prefix))
  );
}

/**
 * Refreshes the session cookie and sends signed-out visitors to sign-in. The token is checked
 * locally (getClaims, cached public keys), so a request costs no network call. Whether the
 * member is still active is not decided here: row security refuses a deactivated member's every
 * read and write, and the app layout ends their session (ARCHITECTURE.md 6.1).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  if (isPublic(request.nextUrl.pathname)) {
    // Refreshes the cookie if it can; the page opens either way.
    await supabase.auth.getClaims();
    return response;
  }
  let claims;
  try {
    claims = await getVerifiedClaims(supabase);
  } catch {
    return new NextResponse(
      "SGA Platform can't check your sign-in right now. You are still signed in; reload in a moment.",
      { status: 503, headers: { "Retry-After": "5" } },
    );
  }
  if (!claims) return NextResponse.redirect(new URL("/sign-in", request.url));
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
