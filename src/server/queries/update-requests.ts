import "server-only";
import { createClient } from "@/lib/supabase/server";

// Reads for "Request update" (task 5.3). Pending means resolved_at is null; the next progress
// update on the initiative resolves it (the trigger in 20261031000023). Everyone who can view
// the initiative can read its requests (RLS), so callers decide who is shown them.

export type PendingUpdateRequest = {
  id: string;
  requestedBy: string | null;
  requestedByName: string | null;
  message: string | null;
  createdAt: string;
};

/** The pending update requests on one initiative, oldest first. */
export async function listPendingUpdateRequests(
  initiativeId: string,
): Promise<PendingUpdateRequest[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("update_requests")
    .select(
      "id, requested_by, message, created_at, requester:members!update_requests_requested_by_fkey(display_name)",
    )
    .eq("initiative_id", initiativeId)
    .is("resolved_at", null)
    .order("created_at", { ascending: true })
    .throwOnError();
  return (data ?? []).map((r) => ({
    id: r.id,
    requestedBy: r.requested_by,
    requestedByName: r.requester?.display_name ?? null,
    message: r.message,
    createdAt: r.created_at,
  }));
}
