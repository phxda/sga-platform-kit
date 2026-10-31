import "server-only";
import { COMM_KIND, type CommStatusKind } from "@/lib/communications";
import type { MetricEntity } from "@/lib/metrics";
import type { StatusKind } from "@/lib/status-kinds";
import { createClient } from "@/lib/supabase/server";
import { getConfigList } from "@/server/queries/config-lists";

// The records behind a report number (task 7.1). The page asks the metric function for the
// IDs a number counts (src/server/queries/metrics.ts) and this reads those records under
// the caller's session, so the list is exactly the number and row security still decides
// what a row may show. Nothing here names the personal notebook.

export type ReportRecord = {
  id: string;
  /** INI-, COM-, TSK-; none for a progress update. */
  ref: string | null;
  title: string;
  /** Where the record opens; null when it has no page of its own. */
  href: string | null;
  status: { label: string; kind: StatusKind } | null;
  /** The date that matters for this kind of record, with what it is the date of. */
  when: { label: string; at: string } | null;
  /** Who and what else, in a line. */
  detail: string | null;
};

/** PostgREST puts ids in the URL; read in chunks so a long list never overflows it. */
const CHUNK = 80;

function chunks<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK)
    out.push(items.slice(i, i + CHUNK));
  return out;
}

async function inChunks<T>(
  ids: readonly string[],
  read: (chunk: string[]) => PromiseLike<T[]>,
): Promise<T[]> {
  const parts = await Promise.all(chunks([...new Set(ids)]).map(read));
  return parts.flat();
}

type RawInitiative = {
  id: string;
  ref: string;
  title: string;
  target_date: string;
  closed_at: string | null;
  initiative_statuses: { label: string; kind: StatusKind } | null;
  outcomes: { label: string } | null;
};

type RawTask = {
  id: string;
  ref: string;
  title: string;
  status: "open" | "done" | "cancelled";
  due_date: string;
  closed_at: string | null;
  owner: { display_name: string | null; full_name: string } | null;
  initiatives: { ref: string; title: string } | null;
  communications: { ref: string; subject: string } | null;
};

type RawCommunication = {
  id: string;
  ref: string;
  subject: string;
  occurred_at: string;
  status_id: string;
  members: { display_name: string | null } | null;
  contacts: { full_name: string } | null;
};

type RawUpdate = {
  id: string;
  body: string;
  created_at: string;
  author: { display_name: string | null } | null;
  initiatives: { ref: string; title: string } | null;
};

const TASK_STATUS: Record<
  RawTask["status"],
  { label: string; kind: StatusKind }
> = {
  open: { label: "Open", kind: "active" },
  done: { label: "Done", kind: "done" },
  cancelled: { label: "Cancelled", kind: "discontinued" },
};

const EXCERPT = 160;

function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > EXCERPT ? `${flat.slice(0, EXCERPT - 1)}…` : flat;
}

async function initiatives(ids: readonly string[]): Promise<ReportRecord[]> {
  const supabase = await createClient();
  const rows = await inChunks(ids, async (chunk) => {
    const { data, error } = await supabase
      .from("initiatives")
      .select(
        "id, ref, title, target_date, closed_at, initiative_statuses(label, kind), outcomes(label)",
      )
      .in("id", chunk);
    if (error) throw new Error(`report records: ${error.message}`);
    return (data ?? []) as unknown as RawInitiative[];
  });
  return rows.map((r) => ({
    id: r.id,
    ref: r.ref,
    title: r.title,
    href: `/initiatives/${r.ref}`,
    status: r.initiative_statuses,
    when: r.closed_at
      ? { label: "Closed", at: r.closed_at }
      : { label: "Target", at: r.target_date },
    detail: r.outcomes?.label ?? null,
  }));
}

async function tasks(ids: readonly string[]): Promise<ReportRecord[]> {
  const supabase = await createClient();
  const rows = await inChunks(ids, async (chunk) => {
    const { data, error } = await supabase
      .from("tasks")
      .select(
        "id, ref, title, status, due_date, closed_at, owner:members!tasks_owner_id_fkey(display_name, full_name), initiatives(ref, title), communications(ref, subject)",
      )
      .in("id", chunk);
    if (error) throw new Error(`report records: ${error.message}`);
    return (data ?? []) as unknown as RawTask[];
  });
  return rows.map((r) => {
    const on = r.initiatives
      ? `${r.initiatives.ref} ${r.initiatives.title}`
      : r.communications
        ? `${r.communications.ref} ${r.communications.subject}`
        : null;
    const owner = r.owner?.display_name ?? r.owner?.full_name ?? null;
    return {
      id: r.id,
      ref: r.ref,
      title: r.title,
      href: r.initiatives
        ? `/initiatives/${r.initiatives.ref}`
        : r.communications
          ? `/communications/${r.communications.ref}`
          : null,
      status: TASK_STATUS[r.status],
      when:
        r.status === "done" && r.closed_at
          ? { label: "Done", at: r.closed_at }
          : { label: "Due", at: r.due_date },
      detail: [owner && `Owner ${owner}`, on && `On ${on}`]
        .filter(Boolean)
        .join(". "),
    };
  });
}

async function communications(ids: readonly string[]): Promise<ReportRecord[]> {
  const supabase = await createClient();
  const [rows, statuses] = await Promise.all([
    inChunks(ids, async (chunk) => {
      const { data, error } = await supabase
        .from("communications")
        .select(
          "id, ref, subject, occurred_at, status_id, members!responsible_member_id(display_name), contacts(full_name)",
        )
        .in("id", chunk);
      if (error) throw new Error(`report records: ${error.message}`);
      return (data ?? []) as unknown as RawCommunication[];
    }),
    getConfigList("communication_statuses", true),
  ]);
  const status = new Map(statuses.map((s) => [s.id, s]));
  return rows.map((r) => {
    const s = status.get(r.status_id);
    const kind = s ? COMM_KIND[s.kind as CommStatusKind] : undefined;
    return {
      id: r.id,
      ref: r.ref,
      title: r.subject,
      href: `/communications/${r.ref}`,
      status: s && kind ? { label: s.label, kind } : null,
      when: { label: "Occurred", at: r.occurred_at },
      detail: [
        r.members?.display_name && `Logged by ${r.members.display_name}`,
        r.contacts?.full_name && `With ${r.contacts.full_name}`,
      ]
        .filter(Boolean)
        .join(". "),
    };
  });
}

async function progressUpdates(
  ids: readonly string[],
): Promise<ReportRecord[]> {
  const supabase = await createClient();
  const rows = await inChunks(ids, async (chunk) => {
    const { data, error } = await supabase
      .from("progress_updates")
      .select(
        "id, body, created_at, author:members!progress_updates_author_id_fkey(display_name), initiatives(ref, title)",
      )
      .in("id", chunk);
    if (error) throw new Error(`report records: ${error.message}`);
    return (data ?? []) as unknown as RawUpdate[];
  });
  return rows.map((r) => ({
    id: r.id,
    ref: null,
    title: r.initiatives
      ? `Update on ${r.initiatives.ref} ${r.initiatives.title}`
      : "Progress update",
    href: r.initiatives ? `/initiatives/${r.initiatives.ref}` : null,
    status: null,
    when: { label: "Posted", at: r.created_at },
    detail: [
      r.author?.display_name && `By ${r.author.display_name}`,
      excerpt(r.body),
    ]
      .filter(Boolean)
      .join(". "),
  }));
}

/** The records an entity's IDs name, in the order a reader scans: newest date first. */
export async function listRecordsBehind(
  entity: MetricEntity,
  ids: readonly string[],
): Promise<ReportRecord[]> {
  if (ids.length === 0) return [];
  const rows =
    entity === "initiative"
      ? await initiatives(ids)
      : entity === "task"
        ? await tasks(ids)
        : entity === "communication"
          ? await communications(ids)
          : entity === "progress_update"
            ? await progressUpdates(ids)
            : [];
  const day = (r: ReportRecord) => r.when?.at ?? "";
  return rows.sort(
    (a, b) => day(b).localeCompare(day(a)) || a.id.localeCompare(b.id),
  );
}
