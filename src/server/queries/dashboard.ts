import "server-only";
import { cache } from "react";
import { filtersToJson, type Filters } from "@/lib/filters";
import type { Access } from "@/lib/permissions";
import type { StatusKind } from "@/lib/status-kinds";
import { createClient } from "@/lib/supabase/server";
import { listMetricTasks, type TaskRow } from "@/server/queries/tasks";

// Reads for the Home Dashboard (task 6.2) beyond the numbers themselves. Every list is the
// records one metric counts (public.metric_initiatives, metric_blockers,
// metric_communications, metric_tasks: task 6.2's migration), read under the caller's
// session with the same filters as the cards, so a row never appears that the count leaves
// out and row security hides what the caller may not read. Each list is one request with
// its owners and names embedded (no per-row lookups), and the page starts them all at once.

/** How many rows each Needs attention group, and the two lists below it, show. */
export const DASHBOARD_ROWS = 5;

export type OwnerName = {
  kind: "member" | "committee";
  id: string;
  name: string;
  /** A member who is no longer active does not count as an owner (metric `unowned`). */
  active: boolean;
};

export type InitiativeBrief = {
  id: string;
  ref: string;
  title: string;
  createdAt: string;
  lastUpdateAt: string;
  closedAt: string | null;
  targetDate: string;
  originatingMemberId: string;
  originator: string;
  leads: OwnerName[];
  supporters: OwnerName[];
  outcome: string | null;
  status: { label: string; kind: StatusKind } | null;
};

const INITIATIVE_BRIEF =
  "id, ref, title, created_at, last_update_at, closed_at, target_date, originating_member_id, originator:members!initiatives_originating_member_id_fkey(display_name), outcomes(label), initiative_statuses(label, kind), initiative_owners(role, member_id, committee_id, member:members!initiative_owners_member_id_fkey(display_name, status), committee:committees(name))";

type RawInitiative = {
  id: string;
  ref: string;
  title: string;
  created_at: string;
  last_update_at: string;
  closed_at: string | null;
  target_date: string;
  originating_member_id: string;
  originator: { display_name: string } | null;
  outcomes: { label: string } | null;
  initiative_statuses: { label: string; kind: StatusKind } | null;
  initiative_owners: {
    role: "lead" | "supporter";
    member_id: string | null;
    committee_id: string | null;
    member: { display_name: string; status: string } | null;
    committee: { name: string } | null;
  }[];
};

function toBrief(r: RawInitiative): InitiativeBrief {
  const owners = (role: "lead" | "supporter") =>
    r.initiative_owners
      .filter((o) => o.role === role)
      .map((o): OwnerName =>
        o.member_id
          ? {
              kind: "member",
              id: o.member_id,
              name: o.member?.display_name ?? "A former member",
              active: o.member?.status === "active",
            }
          : {
              kind: "committee",
              id: o.committee_id ?? "",
              name: o.committee?.name ?? "A committee",
              active: true,
            },
      );
  return {
    id: r.id,
    ref: r.ref,
    title: r.title,
    createdAt: r.created_at,
    lastUpdateAt: r.last_update_at,
    closedAt: r.closed_at,
    targetDate: r.target_date,
    originatingMemberId: r.originating_member_id,
    originator: r.originator?.display_name ?? "A former member",
    leads: owners("lead"),
    supporters: owners("supporter"),
    outcome: r.outcomes?.label ?? null,
    status: r.initiative_statuses,
  };
}

type InitiativeMetric = "overdue_updates" | "unowned" | "initiatives_completed";

const ORDER: Record<InitiativeMetric, { column: string; ascending: boolean }> =
  {
    // The longest silence first.
    overdue_updates: { column: "last_update_at", ascending: true },
    // The longest without an owner first.
    unowned: { column: "created_at", ascending: true },
    // The latest first.
    initiatives_completed: { column: "closed_at", ascending: false },
  };

/** The first rows of an initiative metric, most pressing first. */
export async function listMetricInitiatives(
  key: InitiativeMetric,
  filters: Filters,
  limit = DASHBOARD_ROWS,
): Promise<InitiativeBrief[]> {
  const supabase = await createClient();
  const order = ORDER[key];
  const { data, error } = await supabase
    .rpc("metric_initiatives", {
      p_key: key,
      p_filters: filtersToJson(filters),
    })
    .select(INITIATIVE_BRIEF)
    .order(order.column, { ascending: order.ascending })
    .order("id")
    .limit(limit);
  if (error) throw new Error(`metric_initiatives: ${error.message}`);
  return ((data ?? []) as unknown as RawInitiative[]).map(toBrief);
}

export type BlockerBrief = {
  id: string;
  description: string;
  raisedAt: string;
  needsLeadership: boolean;
  initiative: InitiativeBrief | null;
};

/** The oldest open blockers (metric `blockers_open`), with their initiative and its owners. */
export async function listOpenBlockers(
  filters: Filters,
  limit = DASHBOARD_ROWS,
): Promise<BlockerBrief[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("metric_blockers", { p_filters: filtersToJson(filters) })
    .select(
      `id, description, raised_at, needs_leadership_attention, initiatives(${INITIATIVE_BRIEF})`,
    )
    .order("needs_leadership_attention", { ascending: false })
    .order("raised_at")
    .order("id")
    .limit(limit);
  if (error) throw new Error(`metric_blockers: ${error.message}`);
  type Raw = {
    id: string;
    description: string;
    raised_at: string;
    needs_leadership_attention: boolean;
    initiatives: RawInitiative | null;
  };
  return ((data ?? []) as unknown as Raw[]).map((b) => ({
    id: b.id,
    description: b.description,
    raisedAt: b.raised_at,
    needsLeadership: b.needs_leadership_attention,
    initiative: b.initiatives ? toBrief(b.initiatives) : null,
  }));
}

export type PendingCommunication = {
  id: string;
  ref: string;
  subject: string;
  occurredAt: string;
  responsible: string;
  contact: string;
  department: string | null;
};

/** The longest-waiting communications (metric `communications_pending`). */
export async function listPendingCommunications(
  filters: Filters,
  limit = DASHBOARD_ROWS,
): Promise<PendingCommunication[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("metric_communications", {
      p_key: "communications_pending",
      p_filters: filtersToJson(filters),
    })
    .select(
      "id, ref, subject, occurred_at, contacts(full_name), departments(name), members!responsible_member_id(display_name)",
    )
    .order("occurred_at")
    .order("id")
    .limit(limit);
  if (error) throw new Error(`metric_communications: ${error.message}`);
  type Raw = {
    id: string;
    ref: string;
    subject: string;
    occurred_at: string;
    contacts: { full_name: string } | null;
    departments: { name: string } | null;
    members: { display_name: string } | null;
  };
  return ((data ?? []) as unknown as Raw[]).map((c) => ({
    id: c.id,
    ref: c.ref,
    subject: c.subject,
    occurredAt: c.occurred_at,
    responsible: c.members?.display_name ?? "A former member",
    contact: c.contacts?.full_name ?? "A removed contact",
    department: c.departments?.name ?? null,
  }));
}

/** The most overdue follow-ups (metric `followups_overdue`). */
export async function listOverdueFollowUps(
  filters: Filters,
  limit = DASHBOARD_ROWS,
): Promise<TaskRow[]> {
  return listMetricTasks("followups_overdue", filters, limit);
}

export type Deadline =
  | { kind: "task"; date: string; task: TaskRow }
  | { kind: "initiative"; date: string; initiative: InitiativeBrief };

/**
 * The next deadlines from today: open tasks by due date and open initiatives by target date,
 * both matching the shared filters (filter_tasks, filter_initiatives), merged by date.
 */
export async function listUpcomingDeadlines(
  filters: Filters,
  today: string,
  limit = DASHBOARD_ROWS,
): Promise<Deadline[]> {
  const supabase = await createClient();
  const [tasks, initiatives] = await Promise.all([
    supabase
      .rpc("filter_tasks", {
        p_filters: filtersToJson(filters),
        p_extra: { status: ["open"], due_from: today },
      })
      .select(TASK_COLUMNS)
      .order("due_date")
      .order("id")
      .limit(limit),
    supabase
      .rpc("filter_initiatives", {
        p_filters: filtersToJson(filters),
        p_scope: "all",
      })
      .select(INITIATIVE_BRIEF)
      .gte("target_date", today)
      // Open: closed_at is set exactly while the status is of a closed kind.
      .is("closed_at", null)
      .order("target_date")
      .order("id")
      .limit(limit),
  ]);
  if (tasks.error) throw new Error(`filter_tasks: ${tasks.error.message}`);
  if (initiatives.error)
    throw new Error(`filter_initiatives: ${initiatives.error.message}`);
  const rows: Deadline[] = [
    ...((tasks.data ?? []) as unknown as RawTask[]).map((t): Deadline => ({
      kind: "task",
      date: t.due_date,
      task: taskRow(t),
    })),
    ...((initiatives.data ?? []) as unknown as RawInitiative[]).map(
      (i): Deadline => ({
        kind: "initiative",
        date: i.target_date,
        initiative: toBrief(i),
      }),
    ),
  ];
  return rows
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind),
    )
    .slice(0, limit);
}

const TASK_COLUMNS =
  "id, ref, title, details, status, due_date, closed_at, owner_id, owner:members!tasks_owner_id_fkey(full_name, preferred_name, display_name), initiatives(id, ref, title), communications(id, ref, subject)";

type RawTask = {
  id: string;
  ref: string;
  title: string;
  details: string | null;
  status: TaskRow["status"];
  due_date: string;
  closed_at: string | null;
  owner_id: string;
  owner: {
    full_name: string;
    preferred_name: string | null;
    display_name: string | null;
  } | null;
  initiatives: { id: string; ref: string; title: string } | null;
  communications: { id: string; ref: string; subject: string } | null;
};

function taskRow(r: RawTask): TaskRow {
  return {
    id: r.id,
    ref: r.ref,
    title: r.title,
    details: r.details,
    status: r.status,
    dueDate: r.due_date,
    closedAt: r.closed_at,
    ownerId: r.owner_id,
    ownerName:
      r.owner?.display_name ??
      r.owner?.preferred_name ??
      r.owner?.full_name ??
      "Unknown",
    initiative: r.initiatives,
    communication: r.communications,
  };
}

export type DashboardContext = {
  /** Initiatives with a pending update request from the signed-in member. */
  requestedIds: Set<string>;
  /** Initiatives in a committee the member leads (for Committee Lead permissions). */
  myCommitteeInitiativeIds: Set<string>;
  terms: { name: string; startsOn: string; endsOn: string }[];
};

/** What the dashboard's actions and wording need about the signed-in member. */
export const getDashboardContext = cache(
  async (access: Access): Promise<DashboardContext> => {
    const supabase = await createClient();
    const [requests, committees, terms] = await Promise.all([
      access.memberId
        ? supabase
            .from("update_requests")
            .select("initiative_id")
            .eq("requested_by", access.memberId)
            .is("resolved_at", null)
        : Promise.resolve({ data: [] }),
      access.leadCommitteeIds.length
        ? supabase
            .from("initiative_committees")
            .select("initiative_id")
            .in("committee_id", [...access.leadCommitteeIds])
        : Promise.resolve({ data: [] }),
      supabase.from("terms").select("name, starts_on, ends_on"),
    ]);
    return {
      requestedIds: new Set(
        (requests.data ?? []).map((r) => r.initiative_id as string),
      ),
      myCommitteeInitiativeIds: new Set(
        (committees.data ?? []).flatMap((r) =>
          r.initiative_id ? [r.initiative_id as string] : [],
        ),
      ),
      terms: (terms.data ?? []).map((t) => ({
        name: t.name,
        startsOn: t.starts_on,
        endsOn: t.ends_on,
      })),
    };
  },
);
