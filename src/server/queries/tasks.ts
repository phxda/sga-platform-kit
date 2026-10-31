import "server-only";
import { filtersToJson, type Filters } from "@/lib/filters";
import type { TaskListMetric } from "@/lib/metric-links";
import type { TaskStatus } from "@/lib/tasks";
import { createClient } from "@/lib/supabase/server";

// Reads for tasks and follow-ups (task 3.5), under the caller's session: RLS limits a
// standalone task to its owner, creator and Leadership; linked tasks are part of the record.

export type TaskRow = {
  id: string;
  ref: string;
  title: string;
  details: string | null;
  status: TaskStatus;
  dueDate: string;
  closedAt: string | null;
  ownerId: string;
  ownerName: string;
  initiative: { id: string; ref: string; title: string } | null;
  communication: { id: string; ref: string; subject: string } | null;
};

const SELECT =
  "id, ref, title, details, status, due_date, closed_at, owner_id, owner:members!tasks_owner_id_fkey(full_name, preferred_name, display_name), initiatives(id, ref, title), communications(id, ref, subject)";

type Raw = {
  id: string;
  ref: string;
  title: string;
  details: string | null;
  status: TaskStatus;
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

function toRow(r: Raw): TaskRow {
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

/**
 * Tasks for the Upcoming / Overdue / Completed lists. Pass `ownerId` for one member's own
 * items, or `all: true` for everyone's (the caller must hold `view_all_calendars`). RLS alone
 * is not the owner filter: it also returns tasks the member created and, for anyone who can
 * view records, every task linked to an initiative or communication. So the caller always
 * says which of the two it wants.
 */
export async function listTasks(
  opts: { ownerId: string } | { all: true },
): Promise<TaskRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("tasks")
    .select(SELECT)
    .neq("status", "cancelled")
    .order("due_date")
    .limit(1000);
  if ("ownerId" in opts) query = query.eq("owner_id", opts.ownerId);
  const { data } = await query;
  return ((data ?? []) as unknown as Raw[]).map(toRow);
}

/** Tasks linked to one initiative or communication (shown on that record). */
export async function listTasksFor(link: {
  initiativeId?: string;
  communicationId?: string;
}): Promise<TaskRow[]> {
  const supabase = await createClient();
  let query = supabase.from("tasks").select(SELECT).order("due_date");
  if (link.initiativeId) query = query.eq("initiative_id", link.initiativeId);
  if (link.communicationId)
    query = query.eq("communication_id", link.communicationId);
  const { data } = await query;
  return ((data ?? []) as unknown as Raw[]).map(toRow);
}

/**
 * The tasks a dashboard number counts (`metric=followups_overdue` on the calendar page), for
 * the same filters: exactly the records behind the card (public.metric_tasks).
 */
export async function listMetricTasks(
  key: TaskListMetric,
  filters: Filters,
  limit = 1000,
): Promise<TaskRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("metric_tasks", { p_key: key, p_filters: filtersToJson(filters) })
    .select(SELECT)
    .order("due_date")
    .order("id")
    .limit(limit);
  if (error) throw new Error(`metric_tasks: ${error.message}`);
  return ((data ?? []) as unknown as Raw[]).map(toRow);
}
