import "server-only";
import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

/**
 * True when the request carries `Authorization: Bearer <CRON_SECRET>`. The scheduled jobs
 * (pg_cron through pg_net) have no member session, so this is their only gate. The comparison
 * is constant-time, and a missing secret refuses everything.
 */
export function cronAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
