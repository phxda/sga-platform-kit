// Calendar helpers (task 5.4). Client-safe. Days are "YYYY-MM-DD" strings in Baltimore time
// (the app's calendar day), never Date objects shifted by a zone.
import { addDaysIso } from "@/lib/dates";
import type { StatusKind } from "@/lib/status-kinds";

export type CalendarItemKind = "task" | "initiative" | "meeting";

export type CalendarItem = {
  id: string;
  kind: CalendarItemKind;
  /** The calendar day. */
  date: string;
  /** Meetings: "3:00 PM". */
  time: string | null;
  title: string;
  ref: string;
  /** Where Enter / click opens the item; null for a task not linked to a record. */
  href: string | null;
  statusKind: StatusKind;
  statusLabel: string;
  /** Open tasks past their due date. */
  overdue: boolean;
  ownerName: string | null;
};

export const KIND_LABEL: Record<CalendarItemKind, string> = {
  task: "Task",
  initiative: "Initiative target",
  meeting: "Meeting",
};

/** 0 = Sunday. */
export function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** The Sunday on or before `day`. */
export function startOfWeek(day: string): string {
  return addDaysIso(day, -weekdayOf(day));
}

export function startOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** The same day-of-month `n` months away, clamped to the month's length. */
export function addMonthsIso(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const first = new Date(Date.UTC(y!, m! - 1 + n, 1));
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const month = String(first.getUTCMonth() + 1).padStart(2, "0");
  return `${first.getUTCFullYear()}-${month}-${String(Math.min(d!, last)).padStart(2, "0")}`;
}

/** The weeks of the month containing `day`, Sunday first, padded to whole weeks. */
export function monthWeeks(day: string): string[][] {
  const first = startOfMonth(day);
  const month = day.slice(0, 7);
  let cursor = startOfWeek(first);
  const weeks: string[][] = [];
  do {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDaysIso(cursor, i)));
    cursor = addDaysIso(cursor, 7);
  } while (cursor.slice(0, 7) <= month && weeks.length < 6);
  return weeks;
}

export function weekDays(day: string): string[] {
  const start = startOfWeek(day);
  return Array.from({ length: 7 }, (_, i) => addDaysIso(start, i));
}

export function groupByDate(
  items: readonly CalendarItem[],
): Map<string, CalendarItem[]> {
  const map = new Map<string, CalendarItem[]>();
  for (const item of items) {
    const list = map.get(item.date);
    if (list) list.push(item);
    else map.set(item.date, [item]);
  }
  for (const list of map.values()) {
    list.sort(
      (a, b) =>
        (a.time ? 0 : 1) - (b.time ? 0 : 1) ||
        a.title.localeCompare(b.title) ||
        a.id.localeCompare(b.id),
    );
  }
  return map;
}

/** The day an arrow key moves to (grid navigation): Left/Right one day, Up/Down one week. */
export function moveByKey(day: string, key: string): string | null {
  switch (key) {
    case "ArrowLeft":
      return addDaysIso(day, -1);
    case "ArrowRight":
      return addDaysIso(day, 1);
    case "ArrowUp":
      return addDaysIso(day, -7);
    case "ArrowDown":
      return addDaysIso(day, 7);
    case "PageUp":
      return addMonthsIso(day, -1);
    case "PageDown":
      return addMonthsIso(day, 1);
    default:
      return null;
  }
}
