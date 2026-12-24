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

/** "Fri, Nov 6, 2026": the DatePicker's text, where a hidden year could be saved wrongly. */
export function formatDateWeekdayYear(input: DateInput): string {
  return format(input, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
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

/** A calendar day `days` after `day` ("2026-10-30", 7 -> "2026-11-06"), across months and years. */
export function addDaysIso(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

/** The time of day in Baltimore as "14:30" (24-hour), the form value of a time input. */
export function timeHm(input: DateInput = new Date()): string {
  const date = input instanceof Date ? input : new Date(input);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: DISPLAY_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

/** How far Baltimore's clock is ahead of UTC at an instant, in milliseconds (negative). */
function zoneOffsetMs(at: Date): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: DISPLAY_TIME_ZONE,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    +parts.year!,
    +parts.month! - 1,
    +parts.day!,
    +parts.hour!,
    +parts.minute!,
    +parts.second!,
  );
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/**
 * The instant of a Baltimore wall-clock time: "2026-03-04" and "14:30" become the ISO
 * timestamp for 2:30 PM there. The TypeScript twin of reading a local time in SQL.
 */
export function localToIso(day: string, hm: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const [h, min] = hm.split(":").map(Number);
  const naive = Date.UTC(y!, m! - 1, d!, h!, min!);
  // Two passes settle the offset across a daylight-saving change.
  let guess = naive - zoneOffsetMs(new Date(naive));
  guess = naive - zoneOffsetMs(new Date(guess));
  return new Date(guess).toISOString();
}

/** "14:30" -> "2:30 PM". */
export function formatTimeHm(hm: string): string {
  const [h, m] = hm.split(":").map(Number);
  if (h === undefined || m === undefined || Number.isNaN(h + m)) return hm;
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "October 2026": calendar month headings. Takes any date inside the month. */
export function formatMonthYear(input: DateInput): string {
  return format(input, { month: "long", year: "numeric" });
}
