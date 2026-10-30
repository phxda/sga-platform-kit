/**
 * Date formatting for everything a user sees. SGA reads dates in American
 * order: month first ("October 30, 2026", "Oct 30", "Fri, Nov 6"), never
 * day first ("30 October 2026"). See DESIGN.md, "Dates".
 *
 * Timestamps are shown in Baltimore time. A date-only string ("2026-10-30",
 * as Postgres returns a `date` column) is a calendar day, not an instant, so
 * it is formatted as-is and never shifted by a time zone.
 */

export const DISPLAY_TIME_ZONE = "America/New_York";

export type DateInput = Date | string | number;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

type Parsed = { date: Date; timeZone: string };

function parse(input: DateInput): Parsed {
  if (typeof input === "string" && DATE_ONLY.test(input)) {
    return { date: new Date(`${input}T00:00:00Z`), timeZone: "UTC" };
  }
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid date: ${String(input)}`);
  }
  return { date, timeZone: DISPLAY_TIME_ZONE };
}

function format(input: DateInput, options: Intl.DateTimeFormatOptions): string {
  const { date, timeZone } = parse(input);
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(
    date,
  );
}

/** "October 30, 2026": headings, letters, emails, anything formal. */
export function formatDateLong(input: DateInput): string {
  return format(input, { month: "long", day: "numeric", year: "numeric" });
}

/** "Oct 30, 2026": table cells and field values that need the year. */
export function formatDate(input: DateInput): string {
  return format(input, { month: "short", day: "numeric", year: "numeric" });
}

/** "Oct 30": dates within the current term, in lists and prose. */
export function formatDateShort(input: DateInput): string {
  return format(input, { month: "short", day: "numeric" });
}

/** "Fri, Nov 6": due dates and upcoming events, where the weekday matters. */
export function formatDateWeekday(input: DateInput): string {
  return format(input, { weekday: "short", month: "short", day: "numeric" });
}

/** "Oct 26, 4:12 PM": activity and audit entries. */
export function formatDateTime(input: DateInput): string {
  return format(input, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).replace(/ /g, " ");
}

/** "10/30/2026": only where a numeric date is unavoidable (exports, forms). */
export function formatDateNumeric(input: DateInput): string {
  return format(input, { month: "2-digit", day: "2-digit", year: "numeric" });
}

/**
 * Today's calendar day in Baltimore as "2026-10-30", the TypeScript twin of
 * `private.app_today(now)`. Pass `now` to fix the clock in tests.
 */
export function todayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DISPLAY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
