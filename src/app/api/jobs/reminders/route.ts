import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/server/jobs/auth";
import { runDailyReminders } from "@/server/jobs/reminders";

// Called by pg_cron through pg_net once a day (ARCHITECTURE.md section 9, docs/scheduled-jobs.md).
// There is no member session: the request must carry `Authorization: Bearer <CRON_SECRET>`.
// Safe to call more than once a day: the database creates nothing it already created.
export async function POST(request: NextRequest) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await runDailyReminders(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[jobs/reminders] failed", error);
    return NextResponse.json({ error: "Reminders failed" }, { status: 500 });
  }
}
