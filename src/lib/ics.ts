// iCalendar (RFC 5545) output for the private calendar link (task 5.4, D10). Client-safe, no
// server imports. Tasks and initiative target dates are all-day events (VALUE=DATE); logged
// meetings carry their start in UTC and last an hour.

export type FeedItem = {
  uid: string;
  kind: "task" | "initiative" | "meeting";
  ref: string;
  /** Calendar day in Baltimore, "2026-10-30". */
  date: string;
  /** Meetings only: the instant the meeting happened, ISO 8601. */
  starts_at?: string | null;
  title: string;
  description?: string | null;
  done?: boolean;
  /** App path of the record, e.g. "/initiatives/INI-0042". */
  path?: string | null;
};

/** Escapes TEXT values: backslash, semicolon, comma and line breaks. */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/**
 * Folds a content line to at most 75 octets per physical line (RFC 5545 3.1), never splitting
 * a multi-byte character; continuation lines start with one space.
 */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > limit) {
      out.push(current);
      current = "";
      bytes = 0;
      limit = 74; // the leading space counts
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-10-30" -> "20261030". */
export function icsDate(date: string): string {
  return date.replaceAll("-", "");
}

/** The day after a "YYYY-MM-DD" date, as "YYYYMMDD" (all-day DTEND is exclusive). */
export function icsNextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

/** An instant as UTC "20261030T143000Z". */
export function icsDateTime(value: Date | string): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function summary(item: FeedItem): string {
  if (item.kind === "task")
    return `${item.done ? "Done" : "Due"}: ${item.title}`;
  return item.title;
}

export function buildIcs(opts: {
  name: string;
  items: readonly FeedItem[];
  now?: Date;
  appUrl?: string;
}): string {
  const now = opts.now ?? new Date();
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SGA Platform//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(opts.name)}`,
    "X-WR-TIMEZONE:America/New_York",
  ];
  for (const item of opts.items) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${item.uid}@sga-platform`);
    lines.push(`DTSTAMP:${icsDateTime(now)}`);
    if (item.kind === "meeting" && item.starts_at) {
      const start = new Date(item.starts_at);
      lines.push(`DTSTART:${icsDateTime(start)}`);
      lines.push(`DTEND:${icsDateTime(new Date(start.getTime() + 3_600_000))}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${icsDate(item.date)}`);
      lines.push(`DTEND;VALUE=DATE:${icsNextDay(item.date)}`);
      lines.push("TRANSP:TRANSPARENT");
    }
    lines.push(`SUMMARY:${escapeText(summary(item))}`);
    const description = [item.ref, item.description].filter(Boolean).join("\n");
    lines.push(`DESCRIPTION:${escapeText(description)}`);
    if (item.path && opts.appUrl) {
      lines.push(`URL:${opts.appUrl.replace(/\/$/, "")}${item.path}`);
    }
    lines.push(
      `CATEGORIES:${item.kind === "task" ? "Task" : item.kind === "meeting" ? "Meeting" : "Initiative"}`,
    );
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
