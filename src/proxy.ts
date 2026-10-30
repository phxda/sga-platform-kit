import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";

// Paths anyone can open. Everything else needs a signed-in, active member.
const PUBLIC_PREFIXES = ["/sign-in", "/invite", "/auth", "/dev/sign-in"];
// Placeholder pages from before the app shell (task 2.3). 2.3 deletes this list, which
// makes the proxy deny by default.
// /dev/components is the component gallery; the page itself answers 404 unless APP_ENV is "local".
const OPEN_UNTIL_APP_SHELL = ["/", "/prototypes", "/dev/components"];

function isPublic(pathname: string): boolean {
  return (
    OPEN_UNTIL_APP_SHELL.some(
      (path) =>
        pathname === path || (path !== "/" && pathname.startsWith(`${path}/`)),
    ) ||
    PUBLIC_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )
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
