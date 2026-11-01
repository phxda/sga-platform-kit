import "server-only";
import { NextResponse } from "next/server";
import { getMyAccess } from "@/server/queries/members";

/** A plain-text error for a download that cannot be made. */
export function problem(status: number, message: string): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * The signed-in member's access. The proxy has already sent signed-out visitors to the sign-in
 * page; this is the second check, so a handler never runs for someone without a member record.
 */
export async function requireMember() {
  const access = await getMyAccess();
  return access.memberId ? access : null;
}
