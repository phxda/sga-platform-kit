// Small, pure rules for the initiative page (task 3.7). Client-safe.

import { todayIso } from "@/lib/dates";
import type { StatusKind } from "@/lib/status-kinds";

const DAY_MS = 86_400_000;

/** Whole calendar days from `from` (a date or a timestamp) to `today` ("2026-10-30"), in SGA's time zone. */
export function daysBetween(from: string, today: string): number {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(from)
    ? from
    : todayIso(new Date(from));
  return Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) /
      DAY_MS,
  );
}

/** "today", "yesterday", "4 days ago". */
export function agoText(days: number): string {
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

/** How far off a target date is: "in 6 weeks", "in 5 days", "today", "4 days late". */
export function untilText(target: string, today: string): string {
  const days = -daysBetween(target, today);
  if (days === 0) return "today";
  if (days < 0) return `${-days} ${-days === 1 ? "day" : "days"} late`;
  if (days === 1) return "tomorrow";
  if (days < 14) return `in ${days} days`;
  return `in ${Math.floor(days / 7)} weeks`;
}

export type StatusChoice = { id: string; label: string; kind: StatusKind };

/**
 * Statuses someone may pick on the page (in place or in the composer). Abandoning goes
 * through Abandon, which asks for a reason (D7), so discontinued statuses are never
 * offered. An abandoned initiative keeps its status unless the person may reopen it
 * (abandon rights: the originator or Leadership).
 */
export function statusChoices<T extends StatusChoice>(
  statuses: readonly T[],
  currentId: string,
  canAbandon: boolean,
): T[] {
  const current = statuses.find((s) => s.id === currentId);
  if (current?.kind === "discontinued") {
    return statuses.filter(
      (s) => s.id === currentId || (canAbandon && s.kind !== "discontinued"),
    );
  }
  return statuses.filter((s) => s.kind !== "discontinued");
}

export const isClosedKind = (kind: StatusKind | undefined) =>
  kind === "done" || kind === "discontinued";
