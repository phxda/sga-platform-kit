import "server-only";
import { cache } from "react";
import { valuesOf, type CustomFieldValues } from "@/lib/custom-fields/types";
import type { DepartmentKind } from "@/lib/schemas/directory";
import { createClient } from "@/lib/supabase/server";

export type DirectoryFilters = {
  view: "people" | "organizations";
  q: string;
  kind: DepartmentKind | "";
  departmentId: string;
  subject: string;
  archived: boolean;
};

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
  const { data } = await query;
  const rows = data ?? [];
  const activity = rows.length
    ? await supabase
        .from("contact_activity")
        .select("contact_id, last_interaction_at")
        .in(
          "contact_id",
          rows.map((r) => r.id),
        )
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
  const { data } = await query;
  const rows = data ?? [];
  const ids = rows.map((r) => r.id);
  const [activity, contacts] = ids.length
    ? await Promise.all([
        supabase
          .from("department_activity")
          .select("department_id, last_interaction_at")
          .in("department_id", ids),
        supabase
          .from("contacts")
          .select("department_id")
          .eq("is_archived", false)
          .in("department_id", ids),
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
      .order("name"),
    supabase.from("contacts").select("subject_areas").limit(2000),
    supabase.from("departments").select("subject_areas").limit(2000),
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
        .is("ended_at", null),
    );
  const depId = target.departmentId ?? inherited.departmentId;
  if (depId)
    queries.push(
      supabase
        .from("relationship_owners")
        .select(select)
        .eq("department_id", depId)
        .is("ended_at", null),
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

export type DocumentItem = {
  id: string;
  title: string;
  kind: "file" | "link";
  url: string | null;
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

/** Communications by id (those linked to a record), newest first. Unreadable ids are absent. */
export async function listCommunicationsByIds(
  ids: string[],
): Promise<CommunicationItem[]> {
  if (ids.length === 0) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("communications")
    .select(COMM_SELECT)
    .in("id", ids)
    .order("occurred_at", { ascending: false });
  return ((data ?? []) as unknown as CommRow[]).map(toCommItem);
}

/** Records linked to a directory record, in either direction. */
async function linkedIds(
  type: "contact" | "department",
  id: string,
  linkedType: "communication" | "initiative" | "document",
): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("record_links_both")
    .select("linked_id")
    .eq("record_type", type)
    .eq("record_id", id)
    .eq("linked_type", linkedType);
  return (data ?? []).map((r) => r.linked_id as string);
}

/**
 * Everything the detail pages share: communication history (newest first), the open
 * commitments and open questions on those communications, associated initiatives (linked
 * to the record or to one of its communications) and linked documents.
 */
async function related(
  type: "contact" | "department",
  id: string,
  commFilter: { column: "contact_id" | "department_id"; value: string },
) {
  const supabase = await createClient();
  const [linkedComms, linkedInitiatives, linkedDocs, direct] =
    await Promise.all([
      linkedIds(type, id, "communication"),
      linkedIds(type, id, "initiative"),
      linkedIds(type, id, "document"),
      supabase
        .from("communications")
        .select(COMM_SELECT)
        .eq(commFilter.column, commFilter.value)
        .order("occurred_at", { ascending: false })
        .limit(200),
    ]);
  const byId = new Map<string, CommRow>();
  for (const r of (direct.data ?? []) as unknown as CommRow[])
    byId.set(r.id, r);
  const missing = linkedComms.filter((c) => !byId.has(c));
  if (missing.length) {
    const { data } = await supabase
      .from("communications")
      .select(COMM_SELECT)
      .in("id", missing);
    for (const r of (data ?? []) as unknown as CommRow[]) byId.set(r.id, r);
  }
  const commRows = [...byId.values()].sort((a, b) =>
    b.occurred_at.localeCompare(a.occurred_at),
  );
  const communications = commRows.map(toCommItem);
  const commIds = commRows.map((r) => r.id);

  // Initiatives linked to the record, or to any of its communications.
  const initiativeIds = new Set(linkedInitiatives);
  if (commIds.length) {
    const { data } = await supabase
      .from("record_links_both")
      .select("linked_id")
      .eq("record_type", "communication")
      .eq("linked_type", "initiative")
      .in("record_id", commIds);
    for (const r of data ?? []) initiativeIds.add(r.linked_id as string);
  }

  const [initiatives, documents, commitments] = await Promise.all([
    initiativeIds.size
      ? supabase
          .from("initiatives")
          .select("id, ref, title, initiative_statuses(label, kind)")
          .in("id", [...initiativeIds])
          .order("ref")
      : { data: [] },
    linkedDocs.length
      ? supabase
          .from("documents")
          .select("id, title, kind, url")
          .eq("is_archived", false)
          .in("id", linkedDocs)
          .order("title")
      : { data: [] },
    commIds.length
      ? supabase
          .from("communication_commitments")
          .select("id, party, description, due_date, communication_id")
          .eq("status", "open")
          .in("communication_id", commIds)
          .order("due_date", { ascending: true, nullsFirst: false })
      : { data: [] },
  ]);
  const refOf = new Map(commRows.map((r) => [r.id, r.ref]));
  return {
    communications,
    openQuestions: communications.filter(
      (c) => c.questionsRaised && c.statusKind !== "closed",
    ),
    commitments: (commitments.data ?? []).map((c): CommitmentItem => ({
      id: c.id,
      party: c.party,
      description: c.description,
      dueDate: c.due_date,
      communicationRef: refOf.get(c.communication_id) ?? "",
    })),
    initiatives: (initiatives.data ?? []).map((i): InitiativeItem => ({
      id: i.id,
      ref: i.ref,
      title: i.title,
      statusLabel: i.initiative_statuses?.label ?? "",
      statusKind: i.initiative_statuses?.kind ?? "proposed",
    })),
    documents: (documents.data ?? []).map((d): DocumentItem => ({
      id: d.id,
      title: d.title,
      kind: d.kind,
      url: d.url,
    })),
  };
}

export async function getContactPage(ref: string) {
  const supabase = await createClient();
  const { data: c } = await supabase
    .from("contacts")
    .select("*, departments(id, ref, name, kind)")
    .eq("ref", ref)
    .maybeSingle();
  if (!c) return null;
  const [activity, ownerRows, rel] = await Promise.all([
    supabase
      .from("contact_activity")
      .select("last_interaction_at, communication_count")
      .eq("contact_id", c.id)
      .maybeSingle(),
    owners({ contactId: c.id }, { departmentId: c.department_id }),
    related("contact", c.id, { column: "contact_id", value: c.id }),
  ]);
  return {
    contact: {
      ...c,
      customFields: valuesOf(c.custom_fields),
    },
    department: c.departments,
    lastInteractionAt: activity.data?.last_interaction_at ?? null,
    communicationCount: Number(activity.data?.communication_count ?? 0),
    owners: ownerRows,
    ...rel,
  };
}

export async function getDepartmentPage(ref: string) {
  const supabase = await createClient();
  const { data: d } = await supabase
    .from("departments")
    .select("*")
    .eq("ref", ref)
    .maybeSingle();
  if (!d) return null;
  const [activity, ownerRows, contacts, children, rel, parent] =
    await Promise.all([
      supabase
        .from("department_activity")
        .select("last_interaction_at, communication_count")
        .eq("department_id", d.id)
        .maybeSingle(),
      owners({ departmentId: d.id }, {}),
      supabase
        .from("contacts")
        .select("id, ref, full_name, title, email")
        .eq("department_id", d.id)
        .eq("is_archived", false)
        .order("full_name"),
      supabase
        .from("departments")
        .select("id, ref, name")
        .eq("parent_id", d.id)
        .eq("is_archived", false)
        .order("name"),
      related("department", d.id, { column: "department_id", value: d.id }),
      d.parent_id
        ? supabase
            .from("departments")
            .select("id, ref, name")
            .eq("id", d.parent_id)
            .maybeSingle()
            .then((r) => r.data)
        : Promise.resolve(null),
    ]);
  return {
    department: { ...d, customFields: valuesOf(d.custom_fields) },
    parent,
    lastInteractionAt: activity.data?.last_interaction_at ?? null,
    communicationCount: Number(activity.data?.communication_count ?? 0),
    owners: ownerRows,
    contacts: contacts.data ?? [],
    children: children.data ?? [],
    ...rel,
  };
}
