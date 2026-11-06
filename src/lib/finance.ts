// Finance tab helpers (task 11.3): how a finance status kind looks, the list's columns, and
// the changelog wording. Client-safe and pure.

import type { AuditEntry, ChangeLine } from "@/lib/changelog";
import { SYSTEM_ACTOR } from "@/lib/changelog";
import { formatDate } from "@/lib/dates";
import type { StatusKind } from "@/lib/status-kinds";

export type FinanceKind =
  "requested" | "in_review" | "approved" | "paid" | "denied" | "withdrawn";

/** The shared status glyph and colour for each finance kind (StatusBadge is always used). */
export const FINANCE_KIND: Record<FinanceKind, StatusKind> = {
  requested: "proposed",
  in_review: "active",
  approved: "planned",
  paid: "done",
  denied: "discontinued",
  withdrawn: "paused",
};

export const isClosedFinanceKind = (kind: FinanceKind) =>
  kind === "paid" || kind === "denied" || kind === "withdrawn";

// ---- list columns, kept in the URL as `cols=` like the initiative table ----

export const FINANCE_COLUMNS = [
  { id: "ref", label: "ID", locked: false },
  { id: "title", label: "Request", locked: true },
  { id: "rso", label: "RSO", locked: false },
  { id: "requested", label: "Requested", locked: false },
  { id: "approved", label: "Approved", locked: false },
  { id: "status", label: "Status", locked: false },
  { id: "due", label: "Due", locked: false },
  { id: "contact", label: "SGA contact", locked: false },
  { id: "po", label: "PO or invoice", locked: false },
  { id: "created", label: "Created", locked: false },
] as const;

export type FinanceColumnId = (typeof FINANCE_COLUMNS)[number]["id"];

export const DEFAULT_FINANCE_COLUMNS: FinanceColumnId[] = [
  "ref",
  "title",
  "rso",
  "requested",
  "status",
  "due",
  "contact",
];

/** `cols=ref,title,po` -> known ids in table order, the title always present. */
export function parseFinanceColumns(
  sp: Record<string, string | string[] | undefined>,
): FinanceColumnId[] {
  const raw = Array.isArray(sp.cols) ? sp.cols[0] : sp.cols;
  if (!raw) return DEFAULT_FINANCE_COLUMNS;
  const wanted = new Set(raw.split(",").map((s) => s.trim()));
  return FINANCE_COLUMNS.filter((c) => c.locked || wanted.has(c.id)).map(
    (c) => c.id,
  );
}

/** The `cols` value to store, or null when it is the default. */
export function financeColumnsParam(visible: string[]): string | null {
  const ids = FINANCE_COLUMNS.filter(
    (c) => c.locked || visible.includes(c.id),
  ).map((c) => c.id);
  return ids.join(",") === DEFAULT_FINANCE_COLUMNS.join(",")
    ? null
    : ids.join(",");
}

// ---- changelog wording ----

const FIELD_NAMES: Record<string, string> = {
  title: "title",
  description: "description",
  requested_amount_cents: "requested amount",
  approved_amount_cents: "approved amount",
  status_id: "status",
  outcome_note: "outcome note",
  po_invoice_number: "PO or invoice number",
  due_date: "due date",
  sga_contact_member_id: "SGA contact",
  rso_name: "RSO contact name",
  rso_email: "RSO contact email",
  is_archived: "archived flag",
};

const PROSE = new Set(["description", "outcome_note"]);
const quoted = (text: string) => `“${text}”`;

function change(
  name: string,
  before: string | null,
  after: string | null,
): string {
  if (before !== null && after !== null)
    return `changed ${name} from ${before} to ${after}`;
  if (after !== null) return `set ${name} to ${after}`;
  if (before !== null) return `cleared ${name} (was ${before})`;
  return `changed ${name}`;
}

function linkedLabel(entry: AuditEntry, display: string | null): string {
  const value = (
    entry.action === "delete" ? entry.oldValue : entry.newValue
  ) as {
    linked_type?: string;
  } | null;
  const kind = value?.linked_type === "document" ? "document" : "linked record";
  return `${kind} ${display ? quoted(display) : ""}`.trim();
}

function describeOne(entry: AuditEntry): string {
  if (entry.tableName === "finance_actions") {
    if (entry.action === "insert")
      return entry.newDisplay
        ? `logged an action: ${quoted(entry.newDisplay)}`
        : "logged an action";
    if (entry.action === "delete") return "removed an action";
    return "edited an action";
  }
  if (entry.tableName === "record_links") {
    return entry.action === "delete"
      ? `removed the ${linkedLabel(entry, entry.oldDisplay)}`
      : `added the ${linkedLabel(entry, entry.newDisplay)}`;
  }
  if (entry.action === "insert") return "created the request";
  if (entry.action === "delete") return "deleted the request";

  const field = entry.field ?? "";
  const name = FIELD_NAMES[field] ?? field.replace(/_/g, " ");
  if (field === "is_archived")
    return entry.newValue === true
      ? "archived the request"
      : "restored the request from the archive";
  if (PROSE.has(field)) {
    const empty = (v: unknown) =>
      v === null || v === undefined || (typeof v === "string" && !v.trim());
    if (empty(entry.oldValue) && !empty(entry.newValue))
      return `added the ${name}`;
    if (!empty(entry.oldValue) && empty(entry.newValue))
      return `cleared the ${name}`;
    return `updated the ${name}`;
  }
  const plain = (display: string | null) => {
    if (display === null || display === "") return null;
    if (field === "due_date" && /^\d{4}-\d{2}-\d{2}$/.test(display))
      return formatDate(display);
    if (field === "title") return quoted(display);
    return display;
  };
  return change(name, plain(entry.oldDisplay), plain(entry.newDisplay));
}

/** Plain-language sentences for a finance request's audit rows, newest first as given. */
export function describeFinanceChanges(
  entries: readonly AuditEntry[],
): ChangeLine[] {
  return entries.map((entry) => ({
    id: entry.id,
    occurredAt: entry.occurredAt,
    actor: entry.actorName ?? SYSTEM_ACTOR,
    change: describeOne(entry),
  }));
}
