import "server-only";
import {
  parseRecordRef,
  recordHref,
  RECORD_TYPES,
  type RecordType,
} from "@/lib/record-types";
import { createClient } from "@/lib/supabase/server";
import { safeSearch } from "@/server/queries/directory";
import { financeLinkTargets } from "@/server/queries/finance";

// Reads for record links (task 3.4), under the caller's session. The title column differs
// per table; documents have no human ID and may be archived.

type Cfg = {
  table:
    | "initiatives"
    | "communications"
    | "decisions"
    | "documents"
    | "contacts"
    | "departments";
  title: string;
  ref: boolean;
  archivable: boolean;
};

const CONFIG: Record<RecordType, Cfg> = {
  initiative: {
    table: "initiatives",
    title: "title",
    ref: true,
    archivable: false,
  },
  communication: {
    table: "communications",
    title: "subject",
    ref: true,
    archivable: false,
  },
  decision: {
    table: "decisions",
    title: "title",
    ref: true,
    archivable: false,
  },
  document: {
    table: "documents",
    title: "title",
    ref: false,
    archivable: true,
  },
  contact: {
    table: "contacts",
    title: "full_name",
    ref: true,
    archivable: true,
  },
  department: {
    table: "departments",
    title: "name",
    ref: true,
    archivable: true,
  },
};

/** A record as the linking UI shows it. */
export type LinkCandidate = {
  type: RecordType;
  id: string;
  ref: string | null;
  title: string;
  href: string | null;
};

export type LinkedRecord = Omit<LinkCandidate, "type"> & {
  /** Finance requests appear only on pages of records linked to them, and only to finance_access. */
  type: RecordType | "finance_request";
  linkId: string;
  note: string | null;
};

type Row = Record<string, unknown> & { id: string };

function toCandidate(type: RecordType, row: Row): LinkCandidate {
  const cfg = CONFIG[type];
  const ref = cfg.ref ? (row.ref as string) : null;
  return {
    type,
    id: row.id,
    ref,
    title: String(row[cfg.title] ?? ""),
    href: type === "document" ? null : recordHref(type, ref),
  };
}

function columns(type: RecordType) {
  const cfg = CONFIG[type];
  return ["id", cfg.ref ? "ref" : null, cfg.title].filter(Boolean).join(", ");
}

/** Records of one type by id, keyed by id. Ids the caller cannot read are absent. */
async function byIds(type: RecordType, ids: string[]) {
  const out = new Map<string, LinkCandidate>();
  if (ids.length === 0) return out;
  const supabase = await createClient();
  const { data } = await supabase
    .from(CONFIG[type].table as "contacts")
    .select(columns(type))
    .in("id", ids)
    .throwOnError();
  for (const row of (data ?? []) as unknown as Row[])
    out.set(row.id, toCandidate(type, row));
  return out;
}

/** Everything linked to a record, from either end, grouped by type then title. */
export async function getLinkedRecords(
  type: RecordType | "finance_request",
  id: string,
): Promise<LinkedRecord[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("record_links_both")
    .select("link_id, linked_type, linked_id, note, created_at")
    .eq("record_type", type)
    .eq("record_id", id)
    .order("created_at", { ascending: true })
    .throwOnError();
  const rows = data ?? [];
  const found = await Promise.all(
    RECORD_TYPES.map((t) =>
      byIds(
        t,
        rows.filter((r) => r.linked_type === t).map((r) => r.linked_id!),
      ),
    ),
  );
  const lookup = new Map<
    string,
    Map<string, Omit<LinkedRecord, "linkId" | "note">>
  >(RECORD_TYPES.map((t, i) => [t, found[i]]));
  // The finance end of a link is shown to members with finance access only; for everyone
  // else it is dropped without looking the request up, so no title can leak.
  const financeIds = rows
    .filter((r) => r.linked_type === "finance_request")
    .map((r) => r.linked_id!);
  if (financeIds.length > 0)
    lookup.set("finance_request", await financeLinkTargets(financeIds));
  const items: LinkedRecord[] = [];
  for (const r of rows) {
    const rec = lookup.get(r.linked_type!)?.get(r.linked_id!);
    // A link to a record the caller can't read (an unattached private document) is hidden.
    if (rec) items.push({ ...rec, linkId: r.link_id!, note: r.note });
  }
  const order = (t: LinkedRecord["type"]) =>
    t === "finance_request" ? RECORD_TYPES.length : RECORD_TYPES.indexOf(t);
  return items.sort(
    (a, b) => order(a.type) - order(b.type) || a.title.localeCompare(b.title),
  );
}

/**
 * Candidates for the picker. A pasted ID (`COM-0108`) resolves directly to that record;
 * otherwise each requested type (all when none) is searched by title.
 */
export async function searchLinkable(
  q: string,
  types: RecordType[],
  limit = 8,
): Promise<LinkCandidate[]> {
  const supabase = await createClient();
  const wanted = types.length ? types : [...RECORD_TYPES];
  const pasted = parseRecordRef(q);
  if (pasted) {
    if (types.length && !types.includes(pasted.type)) return [];
    const { data } = await supabase
      .from(CONFIG[pasted.type].table as "contacts")
      .select(columns(pasted.type))
      .eq("ref", pasted.ref)
      .maybeSingle()
      .throwOnError();
    return data ? [toCandidate(pasted.type, data as unknown as Row)] : [];
  }
  const needle = safeSearch(q);
  const perType = await Promise.all(
    wanted.map(async (t) => {
      const cfg = CONFIG[t];
      let query = supabase
        .from(cfg.table as "contacts")
        .select(columns(t))
        .limit(limit);
      if (needle) query = query.ilike(cfg.title as "full_name", `%${needle}%`);
      if (cfg.archivable) query = query.eq("is_archived", false);
      const { data } = await query
        .order(cfg.title as "full_name")
        .throwOnError();
      return ((data ?? []) as unknown as Row[]).map((r) => toCandidate(t, r));
    }),
  );
  return perType.flat();
}
