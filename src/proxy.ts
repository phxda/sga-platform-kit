import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";

// Paths anyone can open. Everything else needs a signed-in, active member. /api/jobs routes
// are called by the scheduler and check their own bearer secret (CRON_SECRET). /api/calendar/<token> is the private ICS link: the
// token is the credential.
const PUBLIC_PREFIXES = [
  "/sign-in",
  "/invite",
  "/auth",
  "/api/jobs",
  "/api/calendar",
];
// /api/export/* (CSV, PDF, the end-of-term ZIP) is deliberately not public: it needs a
// signed-in, active member, and each handler reads under that member's session.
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
 * Refreshes the session cookie on every request, and ends the session of anyone who is no
 * longer an active member (deactivated), so a still-valid token can't be used (ARCHITECTURE.md 6.1).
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

  const { data } = await supabase.auth.getUser();
  const { pathname } = request.nextUrl;

  if (data.user) {
    const { data: access } = await supabase.rpc("my_access");
    const memberId = (access as { member_id?: string | null } | null)
      ?.member_id;
    if (!memberId) {
      await supabase.auth.signOut();
      const redirect = NextResponse.redirect(
        new URL("/sign-in?error=deactivated", request.url),
      );
      for (const cookie of response.cookies.getAll()) {
        redirect.cookies.set(cookie);
      }
      return redirect;
    }
    return response;
  }

  if (!isPublic(pathname)) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
