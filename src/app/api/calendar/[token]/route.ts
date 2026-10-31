import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";
import { buildIcs, type FeedItem } from "@/lib/ics";

// The private calendar link (D10, ARCHITECTURE.md section 12). There is no member session:
// the unguessable token in the path is the credential. The database function resolves it by
// hash and returns only that member's own items; an unknown or reset token is a 404.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token: raw } = await params;
  const token = raw.replace(/\.ics$/i, "");
  const notFound = () =>
    new NextResponse("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  if (!/^[0-9a-f]{64}$/.test(token)) return notFound();

  const supabase = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await supabase.rpc("calendar_feed", {
    p_token: token,
  });
  if (error) {
    console.error("[calendar] feed failed", error.message);
    return new NextResponse("Calendar unavailable", { status: 500 });
  }
  if (!data) return notFound();

  const feed = data as unknown as { member: string; items: FeedItem[] };
  const body = buildIcs({
    name: `SGA: ${feed.member}`,
    items: feed.items,
    appUrl: process.env.APP_URL ?? request.nextUrl.origin,
  });
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="sga-calendar.ics"',
      "Cache-Control": "private, no-store",
    },
  });
}
