import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/server/jobs/auth";
import { deliverPendingEmails } from "@/server/jobs/email";

// Called by pg_cron through pg_net every five minutes (ARCHITECTURE.md section 9). There is no
// member session: the request must carry `Authorization: Bearer <CRON_SECRET>`.
export async function POST(request: NextRequest) {
  if (!cronAuthorized(request)) {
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
