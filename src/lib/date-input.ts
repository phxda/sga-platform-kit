/**
 * Parsing and calendar math for the DatePicker. Dates travel as "YYYY-MM-DD"
 * calendar days (what a Postgres `date` returns) and are shown in American
 * order via src/lib/dates.ts. No time zones are involved.
 */

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

export type Ymd = { year: number; month: number; day: number };

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidYmd({ year, month, day }: Ymd): boolean {
  return (
    year >= 1900 &&
    year <= 2200 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  );
}

export function toIso({ year, month, day }: Ymd): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function fromIso(iso: string): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const ymd = { year: +match[1]!, month: +match[2]!, day: +match[3]! };
  return isValidYmd(ymd) ? ymd : null;
}

export function addDays(ymd: Ymd, days: number): Ymd {
  const date = new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day + days));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

export function addMonths(ymd: Ymd, months: number): Ymd {
  const index = ymd.year * 12 + (ymd.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return { year, month, day: Math.min(ymd.day, daysInMonth(year, month)) };
}

/** 0 = Sunday. */
export function weekdayOf({ year, month, day }: Ymd): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/**
 * Reads what a person types: "Fri, Nov 6", "Nov 6, 2026", "November 6",
 * "11/6/2026", "11/6". A missing year means `defaultYear`.
 * Returns an ISO day, or null when it is not a real date. Day-first input
 * ("6 Nov") is deliberately not accepted.
 */
export function parseDateInput(
  text: string,
  defaultYear: number,
): string | null {
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\.?,?\s+/, "")
    .replace(/\s+/g, " ");
  if (!cleaned) return null;

  let match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/.exec(cleaned);
  if (match) {
    const year = match[3]
      ? match[3].length === 2
        ? 2000 + +match[3]
        : +match[3]
      : defaultYear;
    const ymd = { year, month: +match[1]!, day: +match[2]! };
    return isValidYmd(ymd) ? toIso(ymd) : null;
  }

  match = /^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/.exec(
    cleaned,
  );
  if (match) {
    const name = match[1]!;
    const month =
      MONTHS.findIndex((m) => name.length >= 3 && m.startsWith(name)) + 1;
    if (month === 0) return null;
    const ymd = {
      year: match[3] ? +match[3] : defaultYear,
      month,
      day: +match[2]!,
    };
    return isValidYmd(ymd) ? toIso(ymd) : null;
  }
  return null;
}
