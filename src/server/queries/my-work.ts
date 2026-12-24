import "server-only";
import { EMPTY_FILTERS, filtersToJson, type Filters } from "@/lib/filters";
import { createClient } from "@/lib/supabase/server";
import type { PendingUpdateRequest } from "@/server/queries/update-requests";

// Reads for My Work (task 6.3) beyond the lists other tabs already have. Everything runs
// under the member's session, so row security decides what appears.

/** Every date: My Work is about what is open now, not about a reporting period. */
export const ANY_TIME: Filters = {
  ...EMPTY_FILTERS,
  from: "1900-01-01",
  to: "2999-12-31",
};

/** The shared filters for "mine": any date, with the member dimension set to the viewer. */
export const mineFilters = (memberId: string): Filters => ({
  ...ANY_TIME,
  member: [memberId],
});

/**
 * The initiatives that count as overdue for this member (metric `overdue_updates`: open, and
 * no progress update for the number of days Settings sets). The same definition the Home
 * Dashboard's Needs attention and the lists behind its numbers use.
 */
export async function listMyOverdueUpdateIds(
  memberId: string,
): Promise<Set<string>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("metric_initiatives", {
      p_key: "overdue_updates",
      p_filters: filtersToJson(mineFilters(memberId)),
    })
    .select("id");
  if (error) throw new Error(`metric_initiatives: ${error.message}`);
  return new Set((data ?? []).map((r) => r.id));
}

export type MyUpdateRequest = PendingUpdateRequest & {
  initiative: { id: string; ref: string; title: string };
};

/** Pending "Request update" asks on the given initiatives, oldest first. */
export async function listPendingRequestsOn(
  initiativeIds: readonly string[],
): Promise<MyUpdateRequest[]> {
  if (initiativeIds.length === 0) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("update_requests")
    .select(
      "id, requested_by, message, created_at, initiatives(id, ref, title), requester:members!update_requests_requested_by_fkey(display_name)",
    )
    .in("initiative_id", [...initiativeIds])
    .is("resolved_at", null)
    .order("created_at", { ascending: true })
    .order("id")
    .throwOnError();
  return (data ?? []).flatMap((r) =>
    r.initiatives
      ? [
          {
            id: r.id,
            requestedBy: r.requested_by,
            requestedByName: r.requester?.display_name ?? null,
            message: r.message,
            createdAt: r.created_at,
            initiative: r.initiatives,
          },
        ]
      : [],
  );
}

export type MyRole = "lead" | "supporter";

/** The member's own owner rows: which initiatives they lead and which they support. */
export async function listMyOwnerRoles(
  memberId: string,
): Promise<Map<string, MyRole>> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("initiative_owners")
    .select("initiative_id, role")
    .eq("member_id", memberId)
    .limit(2000)
    .throwOnError();
  const roles = new Map<string, MyRole>();
  for (const row of data ?? []) {
    // A member who both leads and supports is shown as the lead.
    if (roles.get(row.initiative_id) !== "lead")
      roles.set(row.initiative_id, row.role);
  }
  return roles;
}

export type ReportInitiative = {
  id: string;
  ref: string;
  title: string;
  outcome: string | null;
  outcomeExplanation: string | null;
  statusKind: string | null;
};

/** The most initiatives the Senator report names in a table. */
export const REPORT_ROWS = 100;

/** The initiatives behind the Senator report's completed, discontinued and collaboration rows. */
export async function listReportInitiatives(
  ids: readonly string[],
): Promise<Map<string, ReportInitiative>> {
  const unique = [...new Set(ids)].slice(0, REPORT_ROWS);
  if (unique.length === 0) return new Map();
  const supabase = await createClient();
  const { data } = await supabase
    .from("initiatives")
    .select(
      "id, ref, title, outcome_explanation, outcomes(label), initiative_statuses(kind)",
    )
    .in("id", unique)
    .throwOnError();
  return new Map(
    (data ?? []).map((r) => [
      r.id,
      {
        id: r.id,
        ref: r.ref,
        title: r.title,
        outcome: r.outcomes?.label ?? null,
        outcomeExplanation: r.outcome_explanation,
        statusKind: r.initiative_statuses?.kind ?? null,
      },
    ]),
  );
}
