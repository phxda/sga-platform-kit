import "server-only";
import { redirect } from "next/navigation";
import { tabByKey, type TabKey } from "@/lib/nav";
import { can } from "@/lib/permissions";
import { getMyAccess } from "@/server/queries/members";

/**
 * Route guard for a tab's pages. Returns true when the member may open it; false means the
 * layout renders the access screen. Signed-out visitors go to sign-in.
 */
export async function canOpenTab(key: TabKey): Promise<boolean> {
  const access = await getMyAccess();
  if (access.memberId === null) redirect("/auth/deactivated");
  const { capability } = tabByKey(key);
  return !capability || can(access, capability);
}
