import "server-only";
import { daysBetween, localDay } from "@/lib/dashboard";
import { todayIso } from "@/lib/dates";
import type { AuditEntry } from "@/lib/changelog";
import { createClient } from "@/lib/supabase/server";
import {
  FINANCE_PAGE_SIZE,
  type FinanceListQuery,
} from "@/lib/schemas/finance";
import { hasFinanceAccess } from "@/server/finance-access";
import {
  listDocumentsFor,
  type DocumentItem,
} from "@/server/queries/documents";
import { safeSearch } from "@/server/queries/directory";
import { getLinkedRecords, type LinkedRecord } from "@/server/queries/links";

// Reads for finance requests (task 11.2), under the caller's session. Row security returns
// nothing without `finance_access`; each read also checks the capability and returns an
// empty result (or null) rather than querying.

export type FinanceStatusKind =
  "requested" | "in_review" | "approved" | "paid" | "denied" | "withdrawn";

export type FinanceStatusOption = {
  id: string;
  label: string;
  kind: FinanceStatusKind;
  isDefault: boolean;
  isArchived: boolean;
};

export type FinanceRequestRow = {
  id: string;
  ref: string;
  title: string;
  requestedAmountCents: number;
  approvedAmountCents: number | null;
  statusId: string;
  statusLabel: string;
  statusKind: FinanceStatusKind;
  dueDate: string | null;
  isOverdue: boolean;
  sgaContactId: string | null;
  sgaContactName: string | null;
  rsoName: string | null;
  poInvoiceNumber: string | null;
  isArchived: boolean;
  createdAt: string;
  closedAt: string | null;
};

export type FinanceRequestList = {
  rows: FinanceRequestRow[];
  total: number;
  page: number;
  pageSize: number;
};

export type FinanceActionItem = {
  id: string;
  occurredOn: string;
  note: string;
  memberId: string | null;
  memberName: string | null;
  statusId: string | null;
  statusLabel: string | null;
  createdAt: string;
};

export type FinanceRequestDetail = FinanceRequestRow & {
  description: string;
  outcomeNote: string | null;
  rsoEmail: string | null;
  statusChangedAt: string;
  updatedAt: string;
  createdByName: string | null;
};

type Contact = {
  full_name: string | null;
  preferred_name: string | null;
  display_name: string | null;
} | null;
const nameOf = (m: Contact) =>
  m ? (m.display_name ?? m.preferred_name ?? m.full_name ?? "Unknown") : null;

type Raw = {
  id: string;
  ref: string;
  title: string;
  description?: string;
  requested_amount_cents: number;
  approved_amount_cents: number | null;
  status_id: string;
  outcome_note?: string | null;
  due_date: string | null;
  sga_contact_member_id: string | null;
  rso_name: string | null;
  rso_email?: string | null;
  po_invoice_number: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at?: string;
  status_changed_at?: string;
  closed_at: string | null;
  status: { label: string; kind: FinanceStatusKind } | null;
  contact: Contact;
  creator?: Contact;
};

const LIST_COLUMNS =
  "id, ref, title, requested_amount_cents, approved_amount_cents, status_id, due_date, sga_contact_member_id, rso_name, po_invoice_number, is_archived, created_at, closed_at, status:finance_statuses!finance_requests_status_id_fkey(label, kind), contact:members!finance_requests_sga_contact_member_id_fkey(full_name, preferred_name, display_name)";

const DETAIL_COLUMNS = `${LIST_COLUMNS}, description, outcome_note, rso_email, status_changed_at, updated_at, creator:members!finance_requests_created_by_fkey(full_name, preferred_name, display_name)`;

function toRow(r: Raw, today: string): FinanceRequestRow {
  return {
    id: r.id,
    ref: r.ref,
    title: r.title,
    requestedAmountCents: r.requested_amount_cents,
    approvedAmountCents: r.approved_amount_cents,
    statusId: r.status_id,
    statusLabel: r.status?.label ?? "Unknown",
    statusKind: r.status?.kind ?? "requested",
    dueDate: r.due_date,
    isOverdue:
      r.closed_at === null && r.due_date !== null && r.due_date < today,
    sgaContactId: r.sga_contact_member_id,
    sgaContactName: nameOf(r.contact),
    rsoName: r.rso_name,
    poInvoiceNumber: r.po_invoice_number,
    isArchived: r.is_archived,
    createdAt: r.created_at,
    closedAt: r.closed_at,
  };
}

const EMPTY = (page = 1): FinanceRequestList => ({
  rows: [],
  total: 0,
  page,
  pageSize: FINANCE_PAGE_SIZE,
});

/**
 * The finance list: filter by status, SGA contact, RSO, overdue and requested-amount range;
 * search across ref, title, RSO, PO/invoice number and description; newest first, paged.
 */
export async function listFinanceRequests(
  query: FinanceListQuery,
): Promise<FinanceRequestList> {
  if (!(await hasFinanceAccess())) return EMPTY(query.page);
  const supabase = await createClient();
  const today = todayIso();
  let request = supabase
    .from("finance_requests")
    .select(LIST_COLUMNS, { count: "exact" });
  if (!query.includeArchived) request = request.eq("is_archived", false);
  if (query.statusIds.length)
    request = request.in("status_id", query.statusIds);
  if (query.contactId)
    request = request.eq("sga_contact_member_id", query.contactId);
  const rso = safeSearch(query.rso);
  if (rso) request = request.ilike("rso_name", `%${rso}%`);
  if (query.overdue)
    request = request.is("closed_at", null).lt("due_date", today);
  if (query.minAmount !== null)
    request = request.gte("requested_amount_cents", query.minAmount);
  if (query.maxAmount !== null)
    request = request.lte("requested_amount_cents", query.maxAmount);
  const q = safeSearch(query.q);
  if (q) {
    const like = `%${q}%`;
    request = request.or(
      [
        `ref.ilike.${like}`,
        `title.ilike.${like}`,
        `rso_name.ilike.${like}`,
        `po_invoice_number.ilike.${like}`,
        `description.ilike.${like}`,
      ].join(","),
    );
  }
  const from = (query.page - 1) * FINANCE_PAGE_SIZE;
  const { data, count, error } = await request
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + FINANCE_PAGE_SIZE - 1);
  if (error) throw new Error(`finance list: ${error.message}`);
  return {
    rows: ((data ?? []) as unknown as Raw[]).map((r) => toRow(r, today)),
    total: count ?? 0,
    page: query.page,
    pageSize: FINANCE_PAGE_SIZE,
  };
}

/** One request by its FIN- ref, or null (also for callers without finance access). */
export async function getFinanceRequest(
  ref: string,
): Promise<FinanceRequestDetail | null> {
  if (!(await hasFinanceAccess())) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("finance_requests")
    .select(DETAIL_COLUMNS)
    .eq("ref", ref.toUpperCase())
    .maybeSingle()
    .throwOnError();
  if (!data) return null;
  const r = data as unknown as Raw;
  return {
    ...toRow(r, todayIso()),
    description: r.description ?? "",
    outcomeNote: r.outcome_note ?? null,
    rsoEmail: r.rso_email ?? null,
    statusChangedAt: r.status_changed_at ?? r.created_at,
    updatedAt: r.updated_at ?? r.created_at,
    createdByName: nameOf(r.creator ?? null),
  };
}

/** The actions log, newest first. */
export async function listFinanceActions(
  financeRequestId: string,
): Promise<FinanceActionItem[]> {
  if (!(await hasFinanceAccess())) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("finance_actions")
    .select(
      "id, occurred_on, note, member_id, status_id, created_at, member:members!finance_actions_member_id_fkey(full_name, preferred_name, display_name), status:finance_statuses!finance_actions_status_id_fkey(label)",
    )
    .eq("finance_request_id", financeRequestId)
    .order("occurred_on", { ascending: false })
    .order("created_at", { ascending: false })
    .throwOnError();
  type A = {
    id: string;
    occurred_on: string;
    note: string;
    member_id: string | null;
    status_id: string | null;
    created_at: string;
    member: Contact;
    status: { label: string } | null;
  };
  return ((data ?? []) as unknown as A[]).map((a) => ({
    id: a.id,
    occurredOn: a.occurred_on,
    note: a.note,
    memberId: a.member_id,
    memberName: nameOf(a.member),
    statusId: a.status_id,
    statusLabel: a.status?.label ?? null,
    createdAt: a.created_at,
  }));
}

/** Documents attached to the request. */
export async function listFinanceDocuments(
  financeRequestId: string,
): Promise<DocumentItem[]> {
  if (!(await hasFinanceAccess())) return [];
  return listDocumentsFor("finance_request", financeRequestId);
}

/** The request's changelog, newest first. */
export async function listFinanceAudit(
  financeRequestId: string,
): Promise<AuditEntry[]> {
  if (!(await hasFinanceAccess())) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("audit_log")
    .select(
      "id, occurred_at, table_name, row_id, action, field, old_value, new_value, old_display, new_display, actor:members!audit_log_actor_id_fkey(display_name)",
    )
    .eq("entity_type", "finance_request")
    .eq("entity_id", financeRequestId)
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(500)
    .throwOnError();
  return (data ?? []).map((r) => ({
    id: r.id,
    occurredAt: r.occurred_at,
    actorName: r.actor?.display_name ?? null,
    tableName: r.table_name,
    rowId: r.row_id,
    action: r.action,
    field: r.field,
    oldValue: r.old_value,
    newValue: r.new_value,
    oldDisplay: r.old_display,
    newDisplay: r.new_display,
  }));
}

/** The status list for filters and the status picker (archived ones only when asked). */
export async function listFinanceStatuses(
  opts: { includeArchived?: boolean } = {},
): Promise<FinanceStatusOption[]> {
  if (!(await hasFinanceAccess())) return [];
  const supabase = await createClient();
  let request = supabase
    .from("finance_statuses")
    .select("id, label, kind, is_default, is_archived")
    .order("sort_order")
    .order("label");
  if (!opts.includeArchived) request = request.eq("is_archived", false);
  const { data } = await request.throwOnError();
  return (data ?? []).map((s) => ({
    id: s.id,
    label: s.label,
    kind: s.kind,
    isDefault: s.is_default,
    isArchived: s.is_archived,
  }));
}

/** Members who can be named as the SGA point of contact: those who can open the request. */
export async function listFinanceContactOptions(): Promise<
  { id: string; name: string }[]
> {
  if (!(await hasFinanceAccess())) return [];
  const supabase = await createClient();
  const { data: ids } = await supabase
    .rpc("finance_contact_member_ids")
    .throwOnError();
  if (!ids || ids.length === 0) return [];
  const { data } = await supabase
    .from("members")
    .select("id, full_name, preferred_name, display_name")
    .in("id", ids as unknown as string[])
    .order("full_name")
    .throwOnError();
  return (data ?? []).map((m) => ({ id: m.id, name: nameOf(m)! }));
}

/**
 * Finance requests as the other end of a link, by id, for `getLinkedRecords`. Empty unless
 * the caller holds finance access, so no title reaches anyone else.
 */
export async function financeLinkTargets(
  ids: string[],
): Promise<Map<string, Omit<LinkedRecord, "linkId" | "note">>> {
  const out = new Map<string, Omit<LinkedRecord, "linkId" | "note">>();
  if (ids.length === 0 || !(await hasFinanceAccess())) return out;
  const supabase = await createClient();
  const { data } = await supabase
    .from("finance_requests")
    .select("id, ref, title")
    .in("id", ids)
    .throwOnError();
  for (const f of data ?? [])
    out.set(f.id, {
      type: "finance_request",
      id: f.id,
      ref: f.ref,
      title: f.title,
      href: `/finance/${f.ref}`,
    });
  return out;
}

/** Records linked to the request (documents are listed by `listFinanceDocuments`). */
export async function listFinanceLinks(
  financeRequestId: string,
): Promise<LinkedRecord[]> {
  if (!(await hasFinanceAccess())) return [];
  return (await getLinkedRecords("finance_request", financeRequestId)).filter(
    (l) => l.type !== "document",
  );
}

// ---------------------------------------------------------------------------------------
// Attention (task 11.4): what the Home Dashboard, My Work and the reminder job all call
// overdue or stalled. Same rules as `run_reminders`: an open (not closed, not archived)
// request is overdue the day after its due date, and stalled once it has sat in one status
// for the Settings number of days.
// ---------------------------------------------------------------------------------------

export type FinanceAttentionRow = {
  id: string;
  ref: string;
  title: string;
  statusLabel: string;
  statusKind: FinanceStatusKind;
  requestedAmountCents: number;
  dueDate: string | null;
  sgaContactId: string | null;
  sgaContactName: string | null;
  /** Days past the due date, when overdue. */
  daysOverdue: number | null;
  /** Days in the current status, when stalled. */
  daysStalled: number | null;
};

export type FinanceSummary = {
  open: number;
  overdue: number;
  stalled: number;
  /** Open requests still waiting on a decision (requested or in review), requested dollars. */
  pendingCents: number;
  /** Approved and not yet paid, in approved dollars (the request's amount until one is set). */
  approvedUnpaidCents: number;
  attention: FinanceAttentionRow[];
};

type OpenRaw = {
  id: string;
  ref: string;
  title: string;
  requested_amount_cents: number;
  approved_amount_cents: number | null;
  due_date: string | null;
  status_changed_at: string;
  sga_contact_member_id: string | null;
  status: { label: string; kind: FinanceStatusKind } | null;
  contact: Contact;
};

/** At most this many open requests are read; a tracker holds far fewer. */
const OPEN_LIMIT = 1000;

async function readOpen(contactId?: string): Promise<{
  rows: FinanceAttentionRow[];
  raw: OpenRaw[];
}> {
  const supabase = await createClient();
  const today = todayIso();
  const [{ data: settings }, { data }] = await Promise.all([
    supabase
      .from("settings")
      .select("finance_stall_days")
      .eq("id", true)
      .single()
      .throwOnError(),
    (() => {
      let q = supabase
        .from("finance_requests")
        .select(
          "id, ref, title, requested_amount_cents, approved_amount_cents, due_date, status_changed_at, sga_contact_member_id, status:finance_statuses!finance_requests_status_id_fkey(label, kind), contact:members!finance_requests_sga_contact_member_id_fkey(full_name, preferred_name, display_name)",
        )
        .is("closed_at", null)
        .eq("is_archived", false);
      if (contactId) q = q.eq("sga_contact_member_id", contactId);
      return q
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(OPEN_LIMIT)
        .throwOnError();
    })(),
  ]);
  const stallDays = settings?.finance_stall_days ?? 14;
  const raw = (data ?? []) as unknown as OpenRaw[];
  const rows: FinanceAttentionRow[] = [];
  for (const r of raw) {
    const daysOverdue =
      r.due_date !== null && r.due_date < today
        ? daysBetween(r.due_date, today)
        : null;
    const inStatus = daysBetween(localDay(r.status_changed_at), today);
    const daysStalled = inStatus >= stallDays ? inStatus : null;
    if (daysOverdue === null && daysStalled === null) continue;
    rows.push({
      id: r.id,
      ref: r.ref,
      title: r.title,
      statusLabel: r.status?.label ?? "Unknown",
      statusKind: r.status?.kind ?? "requested",
      requestedAmountCents: r.requested_amount_cents,
      dueDate: r.due_date,
      sgaContactId: r.sga_contact_member_id,
      sgaContactName: nameOf(r.contact),
      daysOverdue,
      daysStalled,
    });
  }
  // Most overdue first, then longest stalled.
  rows.sort(
    (a, b) =>
      (b.daysOverdue ?? -1) - (a.daysOverdue ?? -1) ||
      (b.daysStalled ?? -1) - (a.daysStalled ?? -1) ||
      a.ref.localeCompare(b.ref),
  );
  return { rows, raw };
}

/** Overdue or stalled requests whose SGA contact is this member. Empty without finance access. */
export async function listMyFinanceAttention(
  memberId: string,
): Promise<FinanceAttentionRow[]> {
  if (!(await hasFinanceAccess())) return [];
  return (await readOpen(memberId)).rows;
}

/** The Home Dashboard's Finance block, or null for a member without finance access. */
export async function getFinanceSummary(
  limit = 5,
): Promise<FinanceSummary | null> {
  if (!(await hasFinanceAccess())) return null;
  const { rows, raw } = await readOpen();
  let pendingCents = 0;
  let approvedUnpaidCents = 0;
  for (const r of raw) {
    const kind = r.status?.kind;
    if (kind === "requested" || kind === "in_review")
      pendingCents += r.requested_amount_cents;
    if (kind === "approved")
      approvedUnpaidCents +=
        r.approved_amount_cents ?? r.requested_amount_cents;
  }
  return {
    open: raw.length,
    overdue: rows.filter((r) => r.daysOverdue !== null).length,
    stalled: rows.filter((r) => r.daysStalled !== null).length,
    pendingCents,
    approvedUnpaidCents,
    attention: rows.slice(0, limit),
  };
}
