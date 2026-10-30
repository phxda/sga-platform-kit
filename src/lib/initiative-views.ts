// Rules for the Initiatives tab's three views (task 3.8). Pure and client-safe: the URL
// params the views add to the shared filters, who gets which scope, the table's columns,
// and which kanban drops are allowed. The shared filters themselves are src/lib/filters.ts.

import { describeCustomField } from "@/lib/custom-fields/engine";
import { activeDefs, type CustomFieldDef } from "@/lib/custom-fields/types";
import { type Access } from "@/lib/permissions";
import type { StatusKind } from "@/lib/status-kinds";

export type ParamsLike =
  URLSearchParams | Record<string, string | string[] | undefined>;

function get(params: ParamsLike, name: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(name) ?? undefined;
  const value = params[name];
  return (Array.isArray(value) ? value[0] : value) ?? undefined;
}

// ---------------------------------------------------------------------------------------
// Views and scopes
// ---------------------------------------------------------------------------------------

export const INITIATIVE_VIEWS = ["table", "kanban", "completed"] as const;
export type InitiativeView = (typeof INITIATIVE_VIEWS)[number];

export const VIEW_LABELS: Record<InitiativeView, string> = {
  table: "Table",
  kanban: "Kanban",
  completed: "Recently completed",
};

export const SCOPES = ["led", "involving", "committee", "all"] as const;
export type Scope = (typeof SCOPES)[number];

export const SCOPE_LABELS: Record<Scope, string> = {
  led: "Led by me",
  involving: "Involving me",
  committee: "My committee",
  all: "All initiatives",
};

/**
 * The scopes someone may switch between. Everyone has "Led by me" and "Involving me";
 * Committee Leads add "My committee"; Leadership, and the tiers with no initiatives of their
 * own (Executive, Viewer), add every initiative (SPEC: "for exec/leadership every filter
 * possible"). This is a convenience, not a boundary: every member can read every initiative.
 */
export function scopesFor(access: Access): Scope[] {
  const scopes: Scope[] = ["led", "involving"];
  if (access.leadCommitteeIds.length > 0) scopes.push("committee");
  if (
    access.tiers.some(
      (t) => t === "leadership" || t === "executive" || t === "viewer",
    )
  )
    scopes.push("all");
  return scopes;
}

/** Where each person starts: the widest view that is still theirs. */
export function defaultScope(access: Access): Scope {
  const scopes = scopesFor(access);
  if (scopes.includes("all")) return "all";
  if (scopes.includes("committee")) return "committee";
  return "involving";
}

// ---------------------------------------------------------------------------------------
// Table columns
// ---------------------------------------------------------------------------------------

export type StandardColumn = {
  id: string;
  label: string;
  /** Shown until the person chooses their own columns. */
  default?: boolean;
  /** The title column: always shown. */
  locked?: boolean;
};

export const STANDARD_COLUMNS: readonly StandardColumn[] = [
  { id: "ref", label: "ID", default: true },
  { id: "title", label: "Title", locked: true },
  { id: "status", label: "Status", default: true },
  { id: "lead", label: "Lead", default: true },
  { id: "supporters", label: "Supporters" },
  { id: "category", label: "Category", default: true },
  { id: "originator", label: "Started by" },
  { id: "target", label: "Target date", default: true },
  { id: "start", label: "Start date" },
  { id: "updated", label: "Last update", default: true },
  { id: "outcome", label: "Outcome" },
  { id: "progress", label: "Progress summary" },
  { id: "created", label: "Created" },
];

export const DEFAULT_COLUMNS: string[] = STANDARD_COLUMNS.filter(
  (c) => c.default || c.locked,
).map((c) => c.id);

/** Every column id the table can show, standard first, then the active custom fields. */
export function columnIds(defs: CustomFieldDef[]): string[] {
  return [
    ...STANDARD_COLUMNS.map((c) => c.id),
    ...activeDefs(defs).map((d) => describeCustomField(d).id),
  ];
}

/**
 * The visible columns from `cols=ref,status,cf.season`: known ids only, in table order,
 * with the title always present. No `cols` means the defaults.
 */
export function parseColumns(
  params: ParamsLike,
  defs: CustomFieldDef[],
): string[] {
  const raw = get(params, "cols");
  const known = columnIds(defs);
  if (raw === undefined) return DEFAULT_COLUMNS;
  const asked = new Set(raw.split(",").map((v) => v.trim()));
  return known.filter((id) => id === "title" || asked.has(id));
}

/** The `cols` value to store, or null when it is the default (so the URL stays clean). */
export function columnsParam(
  visible: readonly string[],
  defs: CustomFieldDef[],
): string | null {
  const known = columnIds(defs);
  const ordered = known.filter((id) => id === "title" || visible.includes(id));
  return ordered.join(",") === DEFAULT_COLUMNS.join(",")
    ? null
    : ordered.join(",");
}

export type Sort = { id: string; desc: boolean };

/** `sort=target` ascending, `sort=-target` descending; only known columns count. */
export function parseSort(
  params: ParamsLike,
  defs: CustomFieldDef[],
): Sort | null {
  const raw = get(params, "sort")?.trim();
  if (!raw) return null;
  const desc = raw.startsWith("-");
  const id = desc ? raw.slice(1) : raw;
  return columnIds(defs).includes(id) ? { id, desc } : null;
}

export function sortParam(sort: Sort | null): string | null {
  return sort ? `${sort.desc ? "-" : ""}${sort.id}` : null;
}

export const PAGE_SIZE = 50;

export function parsePage(params: ParamsLike): number {
  const n = Number(get(params, "page"));
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

// ---------------------------------------------------------------------------------------
// Reading the view out of the URL
// ---------------------------------------------------------------------------------------

export type ViewParams = {
  view: InitiativeView;
  scope: Scope;
  sort: Sort | null;
  columns: string[];
  page: number;
};

export function parseViewParams(
  params: ParamsLike,
  access: Access,
  defs: CustomFieldDef[],
): ViewParams {
  const view = get(params, "view");
  const scope = get(params, "scope");
  const allowed = scopesFor(access);
  return {
    view: (INITIATIVE_VIEWS as readonly string[]).includes(view ?? "")
      ? (view as InitiativeView)
      : "table",
    scope:
      scope && (allowed as readonly string[]).includes(scope)
        ? (scope as Scope)
        : defaultScope(access),
    sort: parseSort(params, defs),
    columns: parseColumns(params, defs),
    page: parsePage(params),
  };
}

// ---------------------------------------------------------------------------------------
// Kanban moves
// ---------------------------------------------------------------------------------------

export type KanbanStatus = { id: string; label: string; kind: StatusKind };

export type MoveVia =
  /** Saved at once, with an Undo toast. */
  | "direct"
  /** Completing: asks for an outcome and an explanation first. */
  | "outcome"
  /** Abandoning (D7): the Abandon flow, which asks for a reason and an outcome. */
  | "abandon";

export type MoveRule =
  { allowed: true; via: MoveVia } | { allowed: false; reason: string };

/**
 * Whether a card may be dropped on a column, and how. Abandoning is any transition into or
 * out of a discontinued kind (ARCHITECTURE.md 5.2); it only happens through the Abandon
 * flow, so no drop bypasses it. `abandonStatusId` is the status Abandon uses (the first
 * discontinued status), the only discontinued column that accepts a drop.
 */
export function moveRule(args: {
  from: KanbanStatus;
  to: KanbanStatus;
  canEdit: boolean;
  canAbandon: boolean;
  abandonStatusId: string | null;
}): MoveRule {
  const { from, to, canEdit, canAbandon, abandonStatusId } = args;
  if (from.id === to.id)
    return { allowed: false, reason: "It is already there" };
  if (to.kind === "discontinued") {
    if (!canAbandon)
      return {
        allowed: false,
        reason: "Only the person who started it, or Leadership, can abandon it",
      };
    if (from.kind === "done")
      return {
        allowed: false,
        reason: "A completed initiative can't be abandoned. Reopen it first",
      };
    if (to.id !== abandonStatusId)
      return {
        allowed: false,
        reason: "Abandon moves it to a different status",
      };
    return { allowed: true, via: "abandon" };
  }
  if (!canEdit)
    return { allowed: false, reason: "You can't edit this initiative" };
  if (from.kind === "discontinued" && !canAbandon)
    return {
      allowed: false,
      reason:
        "Only the person who started it, or Leadership, can reopen an abandoned initiative",
    };
  return { allowed: true, via: to.kind === "done" ? "outcome" : "direct" };
}
