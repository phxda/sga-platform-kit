import "server-only";
import { fail, type ActionResult } from "@/lib/action-result";
import { can } from "@/lib/permissions";
import { getMyAccess } from "@/server/queries/members";

/**
 * Finance data is for `finance_access` only (Leadership, or a current Finance position).
 * Row security already hides it from everyone else; this check is the second lock, and
 * gives a clear refusal instead of an empty result.
 */
export async function hasFinanceAccess(): Promise<boolean> {
  return can(await getMyAccess(), "finance_access");
}

export const FINANCE_FORBIDDEN = "You don't have access to finance requests.";

/** Null when the caller may proceed, otherwise the refusal to return. */
export async function financeRefusal(): Promise<ActionResult<never> | null> {
  return (await hasFinanceAccess())
    ? null
    : fail("forbidden", FINANCE_FORBIDDEN);
}
