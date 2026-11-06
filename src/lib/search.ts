// Global search and the command palette (task 4.2). Client-safe: no server imports.
//
// `public.search` (ARCHITECTURE.md section 10) returns the records the member may see; this
// file shapes its rows, builds the palette's groups from them (record ID jump, actions,
// recent items, go-to tabs) and keeps the per-member recent items in browser storage.

import { z } from "zod";
import {
  QUICK_ACTIONS,
  type QuickAction,
  type QuickActionKey,
} from "@/lib/quick-actions";
import { STATUS_KINDS } from "@/lib/status-kinds";

/** Result groups in palette order. */
export const SEARCH_TYPES = [
  "initiative",
  "communication",
  "decision",
  "department",
  "contact",
  "member",
  "committee",
  "document",
  "finance_request",
  "minutes",
] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const SEARCH_TYPE_LABELS: Record<SearchType, string> = {
  initiative: "Initiatives",
  communication: "Communications",
  decision: "Decisions",
  department: "Departments",
  contact: "Contacts",
  member: "Members",
  committee: "Committees",
  document: "Documents",
  finance_request: "Finance requests",
  minutes: "Meeting minutes",
};

/** Fewest characters that search; a single letter would match nearly everything. */
export const MIN_QUERY_LENGTH = 2;
/** Results per group in the palette. */
export const PALETTE_GROUP_LIMIT = 5;

// z.guid(): demo ids are not RFC 4122 variants.
export const searchRowSchema = z.object({
  record_type: z.enum(SEARCH_TYPES),
  id: z.guid(),
  ref: z.string().nullable(),
  title: z.string(),
  subtitle: z.string().nullable(),
  url: z.string().startsWith("/"),
  rank: z.number(),
  status_kind: z.enum(STATUS_KINDS).nullable(),
  status_label: z.string().nullable(),
  is_exact: z.boolean(),
});

export type SearchResult = {
  type: SearchType;
  id: string;
  ref: string | null;
  title: string;
  subtitle: string | null;
  url: string;
  statusKind: (typeof STATUS_KINDS)[number] | null;
  statusLabel: string | null;
  /** The typed text was this record's exact ID. */
  exact: boolean;
};

export function toSearchResult(
  row: z.infer<typeof searchRowSchema>,
): SearchResult {
  return {
    type: row.record_type,
    id: row.id,
    ref: row.ref,
    title: row.title,
    subtitle: row.subtitle,
    url: row.url,
    statusKind: row.status_kind,
    statusLabel: row.status_label,
    exact: row.is_exact,
  };
}

export const searchResponseSchema = z.object({
  results: z.array(
    z.object({
      type: z.enum(SEARCH_TYPES),
      id: z.guid(),
      ref: z.string().nullable(),
      title: z.string(),
      subtitle: z.string().nullable(),
      url: z.string().startsWith("/"),
      statusKind: z.enum(STATUS_KINDS).nullable(),
      statusLabel: z.string().nullable(),
      exact: z.boolean(),
    }),
  ),
});

// ---------------------------------------------------------------------------------------
// Palette items and groups
// ---------------------------------------------------------------------------------------

export type RecentItem = {
  /** Page path; the identity of a recent item. */
  url: string;
  title: string;
  /** Record ID such as INI-0042, when the page is a record. */
  ref: string | null;
  at: number;
};

export type PaletteItem =
  | { kind: "result"; id: string; result: SearchResult }
  | { kind: "recent"; id: string; recent: RecentItem }
  | { kind: "action"; id: string; action: QuickAction }
  | { kind: "goto"; id: string; label: string; href: string };

export type PaletteGroup = {
  id: string;
  label: string;
  items: PaletteItem[];
};

export type GotoTab = { label: string; href: string };

/** Actions whose label or hint contains every word typed ("log comm" finds Log communication). */
export function matchActions(
  query: string,
  offered: readonly QuickActionKey[],
): QuickAction[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const available = QUICK_ACTIONS.filter((a) => offered.includes(a.key));
  if (words.length === 0) return available;
  return available.filter((a) => {
    const text = `${a.label} ${a.hint}`.toLowerCase();
    const labelWords = a.label.toLowerCase().split(/\s+/);
    // Every typed word starts a word of the label, or appears in the hint.
    return words.every(
      (w) => labelWords.some((l) => l.startsWith(w)) || text.includes(w),
    );
  });
}

/**
 * The palette's groups, top to bottom. Empty text: recent items, then every action.
 * Typed text: the exact record, matching actions, results by type, matching tabs.
 */
export function buildGroups({
  query,
  results,
  recents,
  offeredActions,
  tabs,
}: {
  query: string;
  results: readonly SearchResult[];
  recents: readonly RecentItem[];
  offeredActions: readonly QuickActionKey[];
  tabs: readonly GotoTab[];
}): PaletteGroup[] {
  const text = query.trim();
  const groups: PaletteGroup[] = [];
  const add = (id: string, label: string, items: PaletteItem[]) => {
    if (items.length > 0) groups.push({ id, label, items });
  };
  const actionItems = (list: QuickAction[]): PaletteItem[] =>
    list.map((action) => ({
      kind: "action",
      id: `action:${action.key}`,
      action,
    }));

  if (text.length === 0) {
    add(
      "recent",
      "Recent",
      recents.map((recent) => ({
        kind: "recent",
        id: `recent:${recent.url}`,
        recent,
      })),
    );
    add("actions", "Actions", actionItems(matchActions("", offeredActions)));
    return groups;
  }

  const resultItem = (result: SearchResult): PaletteItem => ({
    kind: "result",
    id: `result:${result.type}:${result.id}`,
    result,
  });
  add("exact", "Go to record", results.filter((r) => r.exact).map(resultItem));
  add(
    "actions",
    "Actions",
    actionItems(matchActions(text, offeredActions).slice(0, 4)),
  );
  for (const type of SEARCH_TYPES) {
    add(
      type,
      SEARCH_TYPE_LABELS[type],
      results.filter((r) => r.type === type && !r.exact).map(resultItem),
    );
  }
  const lower = text.toLowerCase();
  add(
    "goto",
    "Go to",
    tabs
      .filter((t) => t.label.toLowerCase().includes(lower))
      .map((t) => ({
        kind: "goto",
        id: `goto:${t.href}`,
        label: t.label,
        href: t.href,
      })),
  );
  return groups;
}

/** Every item in display order: what the arrow keys walk through. */
export const flattenGroups = (groups: readonly PaletteGroup[]): PaletteItem[] =>
  groups.flatMap((g) => g.items);

// ---------------------------------------------------------------------------------------
// Recent items: per member, in this browser
// ---------------------------------------------------------------------------------------

const RECENT_PREFIX = "sga.recent.";
export const MAX_RECENTS = 8;

const recentSchema = z.array(
  z.object({
    url: z.string().startsWith("/"),
    title: z.string(),
    ref: z.string().nullable(),
    at: z.number(),
  }),
);

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** The member's recent items, newest first. Anything unreadable gives an empty list. */
export function readRecents(
  memberId: string,
  storage: StorageLike | null = browserStorage(),
): RecentItem[] {
  try {
    const raw = storage?.getItem(RECENT_PREFIX + memberId);
    if (!raw) return [];
    const parsed = recentSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.slice(0, MAX_RECENTS) : [];
  } catch {
    return [];
  }
}

/** Puts a page at the top of the member's recent items (once), keeping the last eight. */
export function pushRecent(
  memberId: string,
  item: Omit<RecentItem, "at">,
  now: number = Date.now(),
  storage: StorageLike | null = browserStorage(),
): RecentItem[] {
  const next = [
    { ...item, at: now },
    ...readRecents(memberId, storage).filter((r) => r.url !== item.url),
  ].slice(0, MAX_RECENTS);
  try {
    storage?.setItem(RECENT_PREFIX + memberId, JSON.stringify(next));
  } catch {
    /* storage full or blocked: recents last for this visit only */
  }
  return next;
}
