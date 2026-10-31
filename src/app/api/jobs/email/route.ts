import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { deliverPendingEmails } from "@/server/jobs/email";

// Called by pg_cron through pg_net every five minutes (ARCHITECTURE.md section 9). There is no
// member session: the request must carry `Authorization: Bearer <CRON_SECRET>`.
function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await deliverPendingEmails(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[jobs/email] failed", error);
    return NextResponse.json({ error: "Delivery failed" }, { status: 500 });
  }
}
