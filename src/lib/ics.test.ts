import { describe, expect, it } from "vitest";
import {
  buildIcs,
  escapeText,
  foldLine,
  icsDate,
  icsDateTime,
  icsNextDay,
  type FeedItem,
} from "./ics";

const NOW = new Date("2026-10-31T12:00:00Z");

describe("escapeText", () => {
  it("escapes backslash, semicolon, comma and newlines", () => {
    expect(escapeText("a\\b;c,d\ne\r\nf")).toBe("a\\\\b\;c\\,d\\ne\\nf");
  });
});

describe("foldLine", () => {
  it("leaves short lines alone", () => {
    expect(foldLine("SUMMARY:short")).toBe("SUMMARY:short");
  });
  it("folds at 75 octets with a leading space on continuations", () => {
    const folded = foldLine(`SUMMARY:${"x".repeat(200)}`);
    const parts = folded.split("\r\n");
    expect(parts[0]).toHaveLength(75);
    for (const p of parts.slice(1)) expect(p.startsWith(" ")).toBe(true);
    for (const p of parts)
      expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(
      `SUMMARY:${"x".repeat(200)}`,
    );
  });
  it("never splits a multi-byte character", () => {
    const line = `SUMMARY:${"é".repeat(100)}`;
    const folded = foldLine(line);
    for (const p of folded.split("\r\n")) {
      expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    }
    expect(folded.replace(/\r\n /g, "")).toBe(line);
  });
});

describe("dates", () => {
  it("formats all-day dates and the exclusive end day", () => {
    expect(icsDate("2026-10-30")).toBe("20261030");
    expect(icsNextDay("2026-10-31")).toBe("20261101");
    expect(icsNextDay("2026-12-31")).toBe("20270101");
  });
  it("formats instants in UTC", () => {
    expect(icsDateTime("2026-10-30T14:30:05Z")).toBe("20261030T143005Z");
  });
});

describe("buildIcs", () => {
  const items: FeedItem[] = [
    {
      uid: "task-1",
      kind: "task",
      ref: "TSK-0001",
      date: "2026-11-13",
      title: "Chase the schedule; again, please",
      description: "Line one\nLine two",
      path: "/calendar",
    },
    {
      uid: "meeting-1",
      kind: "meeting",
      ref: "COM-0002",
      date: "2026-11-02",
      starts_at: "2026-11-02T15:00:00Z",
      title: "Dining meeting",
    },
  ];
  const ics = buildIcs({
    name: "SGA, Jo",
    items,
    now: NOW,
    appUrl: "http://localhost:3000/",
  });

  it("uses CRLF line endings and the calendar envelope", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
  });
  it("writes all-day events with VALUE=DATE and an exclusive end", () => {
    expect(ics).toContain("DTSTART;VALUE=DATE:20261113\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20261114\r\n");
  });
  it("writes meetings with a UTC start and one-hour end", () => {
    expect(ics).toContain("DTSTART:20261102T150000Z\r\n");
    expect(ics).toContain("DTEND:20261102T160000Z\r\n");
  });
  it("has UID, DTSTAMP, escaped text and a record URL", () => {
    expect(ics).toContain("UID:task-1@sga-platform\r\n");
    expect(ics).toContain("DTSTAMP:20261031T120000Z\r\n");
    expect(ics).toContain(
      "SUMMARY:Due: Chase the schedule\; again\\, please\r\n",
    );
    expect(ics).toContain("DESCRIPTION:TSK-0001\\nLine one\\nLine two\r\n");
    expect(ics).toContain("X-WR-CALNAME:SGA\\, Jo\r\n");
    expect(ics).toContain("URL:http://localhost:3000/calendar\r\n");
  });
});
