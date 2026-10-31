import "server-only";
import { EMPTY_FILTERS, filtersToJson } from "@/lib/filters";
import { createClient } from "@/lib/supabase/server";
import { getMetrics } from "@/server/queries/metrics";
import { ANY_TIME } from "@/server/queries/my-work";
import { listCommittees } from "@/server/queries/people";

// Reads for the Committees tab (task 6.4) beyond the lists other tabs already have. The
// counts come from the metrics layer (task 6.1), so a number here is the length of the list
// it opens; nothing is recounted in TypeScript. Everything runs under the caller's session.

export type CommitteeIndexRow = {
  id: string;
  name: string;
  kind: string;
  description: string | null;
  /** Metric `initiatives_in_progress` for the committee, in the default period. */
  active: number;
  /** Metric `overdue_updates` for the committee, in the default period. */
  overdue: number;
};

/** The index: every committee with its active and overdue-update counts. */
export async function getCommitteeIndex(): Promise<CommitteeIndexRow[]> {
  const committees = await listCommittees();
  return Promise.all(
    committees.map(async (c) => {
      const set = await getMetrics({
        filters: { ...EMPTY_FILTERS, committee: [c.id] },
        keys: ["initiatives_in_progress", "overdue_updates"],
      });
      return {
        ...c,
        active: set.scalars.initiatives_in_progress?.value ?? 0,
        overdue: set.scalars.overdue_updates?.value ?? 0,
      };
    }),
  );
}

export type AssignedInitiativeRow = {
  id: string;
  ref: string;
  title: string;
  statusId: string;
  targetDate: string;
  role: "lead" | "supporter";
};

export type AssignedActionRow = {
  id: string;
  ref: string;
  title: string;
  dueDate: string;
  initiative: { ref: string; title: string } | null;
};

export type MemberAssignments = {
  memberId: string;
  initiatives: AssignedInitiativeRow[];
  actions: AssignedActionRow[];
};

/**
 * What each committee member is on the hook for: the open initiatives (of the committee, any
 * date) they lead or support, and their open next actions. Members are the roster passed in.
 */
export async function getCommitteeAssignments(
  committeeId: string,
  memberIds: readonly string[],
): Promise<Map<string, MemberAssignments>> {
  const supabase = await createClient();
  const filters = filtersToJson({ ...ANY_TIME, committee: [committeeId] });
  const [initiatives, tasks] = await Promise.all([
    supabase
      .rpc("filter_initiatives", {
        p_filters: filters,
        p_scope: "all",
        p_custom: {},
      })
      .select(
        "id, ref, title, status_id, target_date, closed_at, initiative_owners(role, member_id)",
      )
      .is("closed_at", null)
      .order("target_date")
      .order("ref")
      .limit(1000),
    supabase
      .rpc("filter_tasks", {
        p_filters: filters,
        p_extra: { status: ["open"] },
      })
      .select(
        "id, ref, title, due_date, owner_id, status, initiatives(ref, title)",
      )
      .order("due_date")
      .order("ref")
      .limit(1000),
  ]);
  if (initiatives.error)
    throw new Error(`committee assignments: ${initiatives.error.message}`);
  if (tasks.error) throw new Error(`committee actions: ${tasks.error.message}`);

  const result = new Map<string, MemberAssignments>(
    memberIds.map((id) => [id, { memberId: id, initiatives: [], actions: [] }]),
  );
  for (const i of initiatives.data ?? []) {
    for (const o of i.initiative_owners ?? []) {
      const entry = o.member_id ? result.get(o.member_id) : undefined;
      if (!entry) continue;
      entry.initiatives.push({
        id: i.id,
        ref: i.ref,
        title: i.title,
        statusId: i.status_id,
        targetDate: i.target_date,
        role: o.role,
      });
    }
  }
  for (const t of tasks.data ?? []) {
    if (t.status !== "open") continue;
    const entry = result.get(t.owner_id);
    if (!entry) continue;
    entry.actions.push({
      id: t.id,
      ref: t.ref,
      title: t.title,
      dueDate: t.due_date,
      initiative: t.initiatives,
    });
  }
  return result;
}
