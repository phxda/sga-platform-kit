// The Home Dashboard's wording (task 6.2): what each card and Needs attention group is
// called, where it links, and the concrete ages and owner lines its rows show ("No update
// for 23 days", "Led by Maya Okafor"). Pure and client-safe. The numbers themselves come
// from the metrics layer (src/server/queries/metrics.ts); nothing here counts records.

import { formatDate, formatDateShort, todayIso } from "@/lib/dates";
import type { Filters } from "@/lib/filters";
import { metricHref, type MetricLink } from "@/lib/metric-links";
import type { DashboardRowKey, NEEDS_ATTENTION_KEYS } from "@/lib/metrics";
import type { StatusKind } from "@/lib/status-kinds";

export type CardKey = Exclude<DashboardRowKey, "communications_pending">;

/** How the strip names each card; the glyph marks the status kind it counts. */
export const CARD_COPY: Record<CardKey, { label: string; glyph?: StatusKind }> =
  {
    initiatives_total: { label: "Initiatives in period" },
    initiatives_in_progress: { label: "In progress", glyph: "active" },
    initiatives_completed: { label: "Completed", glyph: "done" },
    roadblocks: { label: "Roadblocks for Leadership", glyph: "attention" },
    overdue_updates: { label: "Overdue updates" },
    communications_active: { label: "Active communications" },
    followups_overdue: { label: "Overdue follow-ups" },
  };

export type AttentionKey = (typeof NEEDS_ATTENTION_KEYS)[number];

/** The spec's five Needs attention groups, as the dashboard titles them. */
export const ATTENTION_COPY: Record<
  AttentionKey,
  { label: string; empty: string }
> = {
  overdue_updates: {
    label: "Initiatives with overdue updates",
    empty: "Every open initiative has a recent update.",
  },
  blockers_open: {
    label: "Unresolved blockers",
    empty: "No open blockers.",
  },
  communications_pending: {
    label: "Communications awaiting a response",
    empty: "Nothing is waiting on a reply.",
  },
  followups_overdue: {
    label: "Overdue follow-ups",
    empty: "No follow-ups are past due.",
  },
  unowned: {
    label: "Initiatives without an owner",
    empty: "Every open initiative has a lead.",
  },
};

/** The list a card or group opens: exactly its records, for the same filters. */
export function cardHref(
  key: CardKey | AttentionKey | "communications_pending",
  filters: Filters,
): string {
  return metricHref({ key } as MetricLink, filters);
}

/** Whole days from one calendar day to another ("2026-10-07" to "2026-10-30" is 23). */
export function daysBetween(from: string, to: string): number {
  const day = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y!, m! - 1, d!);
  };
  return Math.round((day(to) - day(from)) / 86_400_000);
}

/** A timestamp's calendar day in Baltimore ("2026-10-30"). */
export function localDay(timestamp: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(timestamp)
    ? timestamp
    : todayIso(new Date(timestamp));
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** "No update for 23 days". */
export function noUpdateFor(lastUpdateAt: string, today: string): string {
  return `No update for ${days(daysBetween(localDay(lastUpdateAt), today))}`;
}

/** "Open 8 days" (a blocker raised 8 days ago); "Raised today". */
export function openFor(raisedAt: string, today: string): string {
  const n = daysBetween(localDay(raisedAt), today);
  return n <= 0 ? "Raised today" : `Open ${days(n)}`;
}

/** "Sent Oct 14, 16 days ago". */
export function sentAgo(occurredAt: string, today: string): string {
  const n = daysBetween(localDay(occurredAt), today);
  const when = n <= 0 ? "today" : `${days(n)} ago`;
  return `Sent ${formatDateShort(occurredAt)}, ${when}`;
}

/** "Due Oct 26, 4 days late". */
export function dueLate(dueDate: string, today: string): string {
  return `Due ${formatDateShort(dueDate)}, ${days(daysBetween(dueDate, today))} late`;
}

/** "Created Oct 21, 9 days ago". */
export function createdAgo(createdAt: string, today: string): string {
  const n = daysBetween(localDay(createdAt), today);
  const when = n <= 0 ? "today" : `${days(n)} ago`;
  return `Created ${formatDateShort(createdAt)}, ${when}`;
}

/** "Led by Maya Okafor", "Led by Maya Okafor and Academic Affairs", or null with no lead. */
export function ledBy(leads: readonly string[]): string | null {
  if (leads.length === 0) return null;
  if (leads.length === 1) return `Led by ${leads[0]}`;
  return `Led by ${leads.slice(0, -1).join(", ")} and ${leads[leads.length - 1]}`;
}

/** Change vs. the previous period: "6 more", "1 fewer", "No change". */
export function changeText(delta: number | null): string | null {
  if (delta === null) return null;
  if (delta === 0) return "No change";
  return `${Math.abs(delta)} ${delta > 0 ? "more" : "fewer"}`;
}

/**
 * What the previous period is called in "vs. Spring 2026": the term's name when it is
 * exactly a term, else its dates ("Jan 12 – May 8, 2026").
 */
export function periodName(
  period: { from: string; to: string },
  terms: readonly { name: string; startsOn: string; endsOn: string }[],
): string {
  const term = terms.find(
    (t) => t.startsOn === period.from && t.endsOn === period.to,
  );
  if (term) return term.name;
  return `${formatDateShort(period.from)} – ${formatDate(period.to)}`;
}

/** Whole percent of a total, for chart legends (0 when the total is 0). */
export function percentOf(count: number, total: number): number {
  return total > 0 ? Math.round((count / total) * 100) : 0;
}
