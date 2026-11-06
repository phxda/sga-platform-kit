// The initiative changelog in plain language (task 3.7): audit_log rows become sentences
// such as "Maya Okafor changed status from Planned to In Progress". Client-safe and pure,
// so the wording is unit-tested without a database. Labels were resolved when the row was
// written (audit_log.old_display / new_display), so a renamed status still reads as it
// did at the time.

import {
  formatCustomFieldValue,
  type MemberNames,
} from "@/lib/custom-fields/engine";
import type { CustomFieldDef } from "@/lib/custom-fields/types";
import { formatDate } from "@/lib/dates";

export type AuditEntry = {
  id: number;
  occurredAt: string;
  /** The member who made the change; null for imports, seeds and the reminder job. */
  actorName: string | null;
  tableName: string;
  rowId: string;
  action: "insert" | "update" | "delete";
  field: string | null;
  oldValue: unknown;
  newValue: unknown;
  oldDisplay: string | null;
  newDisplay: string | null;
};

export type ChangeLine = {
  id: number;
  occurredAt: string;
  actor: string;
  /** What they did, starting with a verb: "changed status from Planned to In Progress". */
  change: string;
};

export const SYSTEM_ACTOR = "The system";

/** How each initiative column reads mid-sentence. */
const FIELD_NAMES: Record<string, string> = {
  title: "title",
  description: "description and objectives",
  originating_member_id: "originating member",
  category_id: "category",
  status_id: "status",
  progress_summary: "progress summary",
  start_date: "start date",
  target_date: "target completion date",
  outcome_id: "outcome",
  outcome_explanation: "outcome explanation",
  lessons_learned: "lessons learned",
  handoff_notes: "handoff notes",
  notes: "notes",
};

/** Prose fields: the sentence says it changed; the text itself is on the page. */
const PROSE = new Set([
  "description",
  "progress_summary",
  "outcome_explanation",
  "lessons_learned",
  "handoff_notes",
  "notes",
]);

const DATES = new Set(["start_date", "target_date"]);

const quoted = (text: string) => `“${text}”`;

/** "Grace Liu (supporter)" → { name: "Grace Liu", role: "supporter" }. */
function ownerOf(display: string | null): { name: string; role: string } {
  const match = /^(.*) \((lead|supporter)\)$/.exec(display ?? "");
  if (match) return { name: match[1]!, role: match[2]! };
  return { name: display || "someone", role: "" };
}

const article = (role: string) => (role ? ` as a ${role}` : "");

function plainValue(field: string, display: string | null): string | null {
  if (display === null || display === "") return null;
  if (DATES.has(field) && /^\d{4}-\d{2}-\d{2}$/.test(display))
    return formatDate(display);
  if (field === "title") return quoted(display);
  return display;
}

/** "changed X from A to B", "set X to B", "cleared X (was A)". */
function changeSentence(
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

function proseSentence(name: string, before: unknown, after: unknown): string {
  const empty = (v: unknown) =>
    v === null || v === undefined || (typeof v === "string" && !v.trim());
  if (empty(before) && !empty(after)) return `added the ${name}`;
  if (!empty(before) && empty(after)) return `cleared the ${name}`;
  return `updated the ${name}`;
}

function describeOne(
  entry: AuditEntry,
  context: {
    defs: readonly CustomFieldDef[];
    members: MemberNames;
    ownerNames: ReadonlyMap<string, string>;
  },
): string {
  if (entry.tableName === "initiative_owners") {
    if (entry.action === "insert") {
      const { name, role } = ownerOf(entry.newDisplay);
      return `added ${name}${article(role)}`;
    }
    if (entry.action === "delete") {
      const { name, role } = ownerOf(entry.oldDisplay);
      return `removed ${name}${article(role)}`;
    }
    const name = context.ownerNames.get(entry.rowId) ?? "an owner";
    if (entry.field === "role" && entry.oldDisplay && entry.newDisplay)
      return `changed ${name} from ${entry.oldDisplay} to ${entry.newDisplay}`;
    return `changed ${name}`;
  }

  if (entry.action === "insert") return "created the initiative";
  if (entry.action === "delete") return "deleted the initiative";

  const field = entry.field ?? "";
  if (field.startsWith("custom_fields.")) {
    const key = field.slice("custom_fields.".length);
    const def = context.defs.find((d) => d.key === key);
    if (!def) return `changed ${key}`;
    if (def.fieldType === "long_text")
      return proseSentence(def.label, entry.oldValue, entry.newValue);
    const show = (v: unknown) =>
      v === null || v === undefined
        ? null
        : formatCustomFieldValue(def, v, context.members);
    return changeSentence(
      def.label,
      show(entry.oldValue),
      show(entry.newValue),
    );
  }

  const name = FIELD_NAMES[field] ?? field.replace(/_/g, " ");
  if (PROSE.has(field))
    return proseSentence(name, entry.oldValue, entry.newValue);
  return changeSentence(
    name,
    plainValue(field, entry.oldDisplay),
    plainValue(field, entry.newDisplay),
  );
}

/**
 * Sentences for an initiative's audit rows, in the order given (oldest first from the
 * query). Owner role changes name the person from that owner's insert row when present.
 */
export function describeChanges(
  entries: readonly AuditEntry[],
  context: {
    defs?: readonly CustomFieldDef[];
    members?: MemberNames;
  } = {},
): ChangeLine[] {
  const ownerNames = new Map<string, string>();
  for (const e of entries) {
    if (e.tableName !== "initiative_owners") continue;
    const display = e.action === "delete" ? e.oldDisplay : e.newDisplay;
    if (e.action !== "update" && display)
      ownerNames.set(e.rowId, ownerOf(display).name);
  }
  const ctx = {
    defs: context.defs ?? [],
    members: context.members ?? new Map<string, string>(),
    ownerNames,
  };
  return entries.map((entry) => ({
    id: entry.id,
    occurredAt: entry.occurredAt,
    actor: entry.actorName ?? SYSTEM_ACTOR,
    change: describeOne(entry, ctx),
  }));
}
