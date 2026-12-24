import "server-only";
import { cache } from "react";
import { valuesOf, type CustomFieldValues } from "@/lib/custom-fields/types";
import type { DirectoryFilters } from "@/lib/directory-filters";
import type { DepartmentKind } from "@/lib/schemas/directory";
import { createClient } from "@/lib/supabase/server";

export type { DirectoryFilters };

/** Strips characters that would break a PostgREST filter expression. */
export function safeSearch(q: string): string {
  return q
    .replace(/[,()%_*\\"]/g, " ")
    .trim()
    .slice(0, 80);
}

export type ContactRow = {
  id: string;
  ref: string;
  name: string;
  title: string | null;
  email: string | null;
  departmentId: string | null;
  departmentRef: string | null;
  departmentName: string | null;
  subjectAreas: string[];
  lastInteractionAt: string | null;
  isArchived: boolean;
  customFields: CustomFieldValues;
};

export type DepartmentRow = {
  id: string;
  ref: string;
  name: string;
  kind: DepartmentKind;
  email: string | null;
  subjectAreas: string[];
  contactCount: number;
  lastInteractionAt: string | null;
  isArchived: boolean;
  customFields: CustomFieldValues;
};

export async function listContacts(f: DirectoryFilters): Promise<ContactRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("contacts")
    .select(
      "id, ref, full_name, title, email, department_id, subject_areas, is_archived, custom_fields, departments(ref, name)",
    )
    .eq("is_archived", f.archived)
    .order("full_name")
    .limit(500);
  const q = safeSearch(f.q);
  if (q) {
    query = query.or(
      `full_name.ilike.%${q}%,title.ilike.%${q}%,email.ilike.%${q}%,ref.ilike.%${q}%`,
    );
  }
  if (f.departmentId) query = query.eq("department_id", f.departmentId);
  if (f.subject) query = query.contains("subject_areas", [f.subject]);
  const { data } = await query.throwOnError();
  const rows = data ?? [];
  const activity = rows.length
    ? await supabase
        .from("contact_activity")
        .select("contact_id, last_interaction_at")
        .in(
          "contact_id",
          rows.map((r) => r.id),
        )
        .throwOnError()
    : { data: [] };
  const last = new Map(
    (activity.data ?? []).map((a) => [a.contact_id, a.last_interaction_at]),
  );
  return rows.map((r) => ({
    id: r.id,
    ref: r.ref,
    name: r.full_name,
    title: r.title,
    email: r.email,
    departmentId: r.department_id,
    departmentRef: r.departments?.ref ?? null,
    departmentName: r.departments?.name ?? null,
    subjectAreas: r.subject_areas,
    lastInteractionAt: last.get(r.id) ?? null,
    isArchived: r.is_archived,
    customFields: valuesOf(r.custom_fields),
  }));
}

export async function listDepartments(
  f: DirectoryFilters,
): Promise<DepartmentRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("departments")
    .select(
      "id, ref, name, kind, email, subject_areas, is_archived, custom_fields",
    )
    .eq("is_archived", f.archived)
    .order("name")
    .limit(500);
  const q = safeSearch(f.q);
  if (q) {
    query = query.or(
      `name.ilike.%${q}%,ref.ilike.%${q}%,description.ilike.%${q}%,email.ilike.%${q}%`,
    );
  }
  if (f.kind) query = query.eq("kind", f.kind);
  if (f.subject) query = query.contains("subject_areas", [f.subject]);
  const { data } = await query.throwOnError();
  const rows = data ?? [];
  const ids = rows.map((r) => r.id);
  const [activity, contacts] = ids.length
    ? await Promise.all([
        supabase
          .from("department_activity")
          .select("department_id, last_interaction_at")
          .in("department_id", ids)
          .throwOnError(),
        supabase
          .from("contacts")
          .select("department_id")
          .eq("is_archived", false)
          .in("department_id", ids)
          .throwOnError(),
      ])
    : [{ data: [] }, { data: [] }];
  const last = new Map(
    (activity.data ?? []).map((a) => [a.department_id, a.last_interaction_at]),
  );
  const counts = new Map<string, number>();
  for (const c of contacts.data ?? []) {
    if (c.department_id)
      counts.set(c.department_id, (counts.get(c.department_id) ?? 0) + 1);
  }
  return rows.map((r) => ({
    id: r.id,
    ref: r.ref,
    name: r.name,
    kind: r.kind,
    email: r.email,
    subjectAreas: r.subject_areas,
    contactCount: counts.get(r.id) ?? 0,
    lastInteractionAt: last.get(r.id) ?? null,
    isArchived: r.is_archived,
    customFields: valuesOf(r.custom_fields),
  }));
}

/** Departments for pickers (active only), and every distinct subject area for the filter. */
export const getDirectoryOptions = cache(async () => {
  const supabase = await createClient();
  const [departments, contactAreas, departmentAreas] = await Promise.all([
    supabase
      .from("departments")
      .select("id, ref, name, kind")
      .eq("is_archived", false)
      .order("name")
      .throwOnError(),
    supabase
      .from("contacts")
      .select("subject_areas")
      .limit(2000)
      .throwOnError(),
    supabase
      .from("departments")
      .select("subject_areas")
      .limit(2000)
      .throwOnError(),
  ]);
  const subjects = new Set<string>();
  for (const row of [
    ...(contactAreas.data ?? []),
    ...(departmentAreas.data ?? []),
  ])
    for (const s of row.subject_areas) subjects.add(s);
  return {
    departments: departments.data ?? [],
    subjects: [...subjects].sort((a, b) => a.localeCompare(b)),
  };
});

export type OwnerRow = {
  id: string;
  memberId: string;
  memberName: string;
  roleLabel: string;
  assignedAt: string;
  /** Held on the department rather than the contact itself. */
  inherited: boolean;
};

async function owners(
  target: { contactId?: string; departmentId?: string | null },
  inherited: { departmentId?: string | null },
): Promise<OwnerRow[]> {
  const supabase = await createClient();
  const select =
    "id, member_id, role_label, assigned_at, department_id, contact_id, members!member_id(display_name)";
  const queries = [];
  if (target.contactId)
    queries.push(
      supabase
        .from("relationship_owners")
        .select(select)
        .eq("contact_id", target.contactId)
        .is("ended_at", null)
        .throwOnError(),
    );
  const depId = target.departmentId ?? inherited.departmentId;
  if (depId)
    queries.push(
      supabase
        .from("relationship_owners")
        .select(select)
        .eq("department_id", depId)
        .is("ended_at", null)
        .throwOnError(),
    );
  const results = await Promise.all(queries);
  return results.flatMap((r) =>
    (r.data ?? []).map((o) => ({
      id: o.id,
      memberId: o.member_id,
      memberName: o.members?.display_name ?? "Unknown member",
      roleLabel: o.role_label,
      assignedAt: o.assigned_at,
      inherited: o.contact_id === null && !!target.contactId,
    })),
  );
}

export type CommunicationItem = {
  id: string;
  ref: string;
  subject: string;
  occurredAt: string;
  channel: string;
  statusLabel: string;
  statusKind: "awaiting_response" | "responded" | "follow_up" | "closed";
  responsible: string;
  questionsRaised: string | null;
  summary: string;
  contactName?: string;
  /** The follow-up task made from this communication; null when it has none (or only a cancelled one). */
  followUp: { status: "open" | "done"; dueDate: string } | null;
};

export type CommitmentItem = {
  id: string;
  party: "sga" | "external";
  description: string;
  dueDate: string | null;
  communicationRef: string;
};

export type InitiativeItem = {
  id: string;
  ref: string;
  title: string;
  statusLabel: string;
  statusKind: string;
};

const COMM_SELECT =
  "id, ref, subject, summary, occurred_at, questions_raised, contact_id, contacts(full_name), communication_channels(label), communication_statuses(label, kind), members!responsible_member_id(display_name), tasks(status, due_date)";

type CommRow = {
  id: string;
  ref: string;
  subject: string;
  summary: string;
  occurred_at: string;
  questions_raised: string | null;
  tasks: { status: "open" | "done" | "cancelled"; due_date: string }[];
  contacts: { full_name: string } | null;
  communication_channels: { label: string } | null;
  communication_statuses: {
    label: string;
    kind: CommunicationItem["statusKind"];
  } | null;
  members: { display_name: string } | null;
};

/** The open follow-up with the earliest deadline, else the latest finished one. */
function pickFollowUp(tasks: CommRow["tasks"]): CommunicationItem["followUp"] {
  const open = tasks
    .filter((t) => t.status === "open")
    .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  if (open) return { status: "open", dueDate: open.due_date };
  const done = tasks
    .filter((t) => t.status === "done")
    .sort((a, b) => b.due_date.localeCompare(a.due_date))[0];
  return done ? { status: "done", dueDate: done.due_date } : null;
}

function toCommItem(r: CommRow): CommunicationItem {
  return {
    id: r.id,
    ref: r.ref,
    subject: r.subject,
    occurredAt: r.occurred_at,
    channel: r.communication_channels?.label ?? "",
    statusLabel: r.communication_statuses?.label ?? "",
    statusKind: r.communication_statuses?.kind ?? "awaiting_response",
    responsible: r.members?.display_name ?? "",
    questionsRaised: r.questions_raised,
    summary: r.summary,
    contactName: r.contacts?.full_name,
    followUp: pickFollowUp(r.tasks ?? []),
  };
}

/** Communications by id (those linked to a record), oldest first. Unreadable ids are absent. */
export async function listCommunicationsByIds(
  ids: string[],
): Promise<CommunicationItem[]> {
  if (ids.length === 0) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("communications")
    .select(COMM_SELECT)
    .in("id", ids)
    .order("occurred_at", { ascending: true })
    .throwOnError();
  return ((data ?? []) as unknown as CommRow[]).map(toCommItem);
}

/** Records linked to a directory record, in either direction. */
async function linkedIds(
  type: "contact" | "department",
  id: string,
  linkedType: "communication" | "initiative",
): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("record_links_both")
    .select("linked_id")
    .eq("record_type", type)
    .eq("record_id", id)
    .eq("linked_type", linkedType)
    .throwOnError();
  return (data ?? []).map((r) => r.linked_id as string);
}

/** Communications shown in the history before "Show more" (and added by each click). */
export const HISTORY_PAGE_SIZE = 200;

/** Ids per `.in()` filter, so request URLs stay short however long a history is. */
const IN_CHUNK = 150;

function chunked<T>(items: T[], size = IN_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size));
  return out;
}

/**
 * Every communication in scope (those with the contact or department, and those linked to
 * it), newest first, as id and time only. Pages through the table, so no row cap applies.
 */
async function allCommunicationRefs(
  commFilter: { column: "contact_id" | "department_id"; value: string },
  linkedComms: string[],
): Promise<{ id: string; occurred_at: string }[]> {
  const supabase = await createClient();
  const byId = new Map<string, { id: string; occurred_at: string }>();
  const step = 1000;
  for (let from = 0; ; from += step) {
    const { data } = await supabase
      .from("communications")
      .select("id, occurred_at")
      .eq(commFilter.column, commFilter.value)
      .order("occurred_at", { ascending: false })
      .order("id")
      .range(from, from + step - 1)
      .throwOnError();
    for (const r of data ?? []) byId.set(r.id, r);
    if ((data?.length ?? 0) < step) break;
  }
  const missing = linkedComms.filter((c) => !byId.has(c));
  const rows = await Promise.all(
    chunked(missing).map(async (ids) => {
      const { data } = await supabase
        .from("communications")
        .select("id, occurred_at")
        .in("id", ids)
        .throwOnError();
      return data ?? [];
    }),
  );
  for (const r of rows.flat()) byId.set(r.id, r);
  return [...byId.values()].sort(
    (a, b) =>
      b.occurred_at.localeCompare(a.occurred_at) || a.id.localeCompare(b.id),
  );
}

/**
 * Everything the detail pages share: communication history (the latest `historyLimit`, oldest first,
 * of them plus the true total), the open commitments and open questions on all of the
 * record's communications, associated initiatives (linked to the record or to one of its
 * communications). Commitments, questions and initiatives are computed
 * over every communication, never just the ones the history shows.
 */
async function related(
  type: "contact" | "department",
  id: string,
  commFilter: { column: "contact_id" | "department_id"; value: string },
  historyLimit = HISTORY_PAGE_SIZE,
) {
  const supabase = await createClient();
  const [linkedComms, linkedInitiatives] = await Promise.all([
    linkedIds(type, id, "communication"),
    linkedIds(type, id, "initiative"),
  ]);
  const scope = await allCommunicationRefs(commFilter, linkedComms);
  const commIds = scope.map((r) => r.id);

  const historyIds = commIds.slice(0, historyLimit);
  const [historyRows, questionRows, linkRows, commitmentRows] =
    await Promise.all([
      Promise.all(
        chunked(historyIds).map(async (ids) => {
          const { data } = await supabase
            .from("communications")
            .select(COMM_SELECT)
            .in("id", ids)
            .throwOnError();
          return (data ?? []) as unknown as CommRow[];
        }),
      ),
      Promise.all(
        chunked(commIds).map(async (ids) => {
          const { data } = await supabase
            .from("communications")
            .select(COMM_SELECT)
            .not("questions_raised", "is", null)
            .in("id", ids)
            .throwOnError();
          return (data ?? []) as unknown as CommRow[];
        }),
      ),
      Promise.all(
        chunked(commIds).map(async (ids) => {
          const { data } = await supabase
            .from("record_links_both")
            .select("linked_id")
            .eq("record_type", "communication")
            .eq("linked_type", "initiative")
            .in("record_id", ids)
            .throwOnError();
          return data ?? [];
        }),
      ),
      Promise.all(
        chunked(commIds).map(async (ids) => {
          const { data } = await supabase
            .from("communication_commitments")
            .select(
              "id, party, description, due_date, communication_id, communications(ref)",
            )
            .eq("status", "open")
            .in("communication_id", ids)
            .throwOnError();
          return data ?? [];
        }),
      ),
    ]);
  const byTime = (a: CommRow, b: CommRow) =>
    b.occurred_at.localeCompare(a.occurred_at);
  // The history shows the most recent `historyLimit`, read oldest to newest.
  const communications = historyRows
    .flat()
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))
    .map(toCommItem);
  const openQuestions = questionRows
    .flat()
    .sort(byTime)
    .map(toCommItem)
    .filter((c) => c.questionsRaised && c.statusKind !== "closed");

  // Initiatives linked to the record, or to any of its communications.
  const initiativeIds = new Set(linkedInitiatives);
  for (const r of linkRows.flat()) initiativeIds.add(r.linked_id as string);

  const initiativeRows = await Promise.all(
    chunked([...initiativeIds]).map(async (ids) => {
      const { data } = await supabase
        .from("initiatives")
        .select("id, ref, title, initiative_statuses(label, kind)")
        .in("id", ids)
        .throwOnError();
      return data ?? [];
    }),
  );
  const initiatives = initiativeRows
    .flat()
    .sort((a, b) => a.ref.localeCompare(b.ref));
  const commitments = commitmentRows.flat().sort((a, b) => {
    if (a.due_date === b.due_date) return 0;
    if (!a.due_date) return 1;
    if (!b.due_date) return -1;
    return a.due_date.localeCompare(b.due_date);
  });
  return {
    communications,
    communicationTotal: commIds.length,
    openQuestions,
    commitments: commitments.map((c): CommitmentItem => ({
      id: c.id,
      party: c.party,
      description: c.description,
      dueDate: c.due_date,
      communicationRef:
        (c.communications as unknown as { ref: string } | null)?.ref ?? "",
    })),
    initiatives: initiatives.map((i): InitiativeItem => ({
      id: i.id,
      ref: i.ref,
      title: i.title,
      statusLabel: i.initiative_statuses?.label ?? "",
      statusKind: i.initiative_statuses?.kind ?? "proposed",
    })),
  };
}

/** The contact alone, with its department: all the edit form needs. */
export async function getContact(ref: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("contacts")
    .select("*, departments(id, ref, name, kind)")
    .eq("ref", ref)
    .maybeSingle()
    .throwOnError();
  return data && { ...data, customFields: valuesOf(data.custom_fields) };
}

export async function getContactPage(ref: string, historyLimit?: number) {
  const supabase = await createClient();
  const c = await getContact(ref);
  if (!c) return null;
  const [activity, ownerRows, rel] = await Promise.all([
    supabase
      .from("contact_activity")
      .select("last_interaction_at, communication_count")
      .eq("contact_id", c.id)
      .maybeSingle()
      .throwOnError(),
    owners({ contactId: c.id }, { departmentId: c.department_id }),
    related(
      "contact",
      c.id,
      { column: "contact_id", value: c.id },
      historyLimit,
    ),
  ]);
  return {
    contact: c,
    department: c.departments,
    lastInteractionAt: activity.data?.last_interaction_at ?? null,
    communicationCount: Number(activity.data?.communication_count ?? 0),
    owners: ownerRows,
    ...rel,
  };
}

/** The department alone: all the edit form needs. */
export async function getDepartment(ref: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("departments")
    .select("*")
    .eq("ref", ref)
    .maybeSingle()
    .throwOnError();
  return data && { ...data, customFields: valuesOf(data.custom_fields) };
}

export async function getDepartmentPage(ref: string, historyLimit?: number) {
  const supabase = await createClient();
  const d = await getDepartment(ref);
  if (!d) return null;
  const [activity, ownerRows, contacts, children, rel, parent] =
    await Promise.all([
      supabase
        .from("department_activity")
        .select("last_interaction_at, communication_count")
        .eq("department_id", d.id)
        .maybeSingle()
        .throwOnError(),
      owners({ departmentId: d.id }, {}),
      supabase
        .from("contacts")
        .select("id, ref, full_name, title, email")
        .eq("department_id", d.id)
        .eq("is_archived", false)
        .order("full_name")
        .throwOnError(),
      supabase
        .from("departments")
        .select("id, ref, name")
        .eq("parent_id", d.id)
        .eq("is_archived", false)
        .order("name")
        .throwOnError(),
      related(
        "department",
        d.id,
        { column: "department_id", value: d.id },
        historyLimit,
      ),
      d.parent_id
        ? supabase
            .from("departments")
            .select("id, ref, name")
            .eq("id", d.parent_id)
            .maybeSingle()
            .throwOnError()
            .then((r) => r.data)
        : Promise.resolve(null),
    ]);
  return {
    department: d,
    parent,
    lastInteractionAt: activity.data?.last_interaction_at ?? null,
    communicationCount: Number(activity.data?.communication_count ?? 0),
    owners: ownerRows,
    contacts: contacts.data ?? [],
    children: children.data ?? [],
    ...rel,
  };
}
