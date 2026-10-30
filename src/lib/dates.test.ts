import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateLong,
  formatDateNumeric,
  formatDateShort,
  formatDateTime,
  formatDateWeekday,
  todayIso,
} from "./dates";

// 2026-10-30 16:12 in Baltimore (EDT, UTC-4).
const instant = new Date("2026-10-30T20:12:00Z");

describe("American date formats", () => {
  it("puts the month first in the long form", () => {
    expect(formatDateLong(instant)).toBe("October 30, 2026");
  });

  it("formats the medium form with the year", () => {
    expect(formatDate(instant)).toBe("Oct 30, 2026");
  });

  it("formats the short form without the year", () => {
    expect(formatDateShort(instant)).toBe("Oct 30");
  });

  it("formats the weekday form", () => {
    expect(formatDateWeekday("2026-11-06")).toBe("Fri, Nov 6");
  });

  it("formats date and time with a 12-hour clock", () => {
    expect(formatDateTime(instant)).toBe("Oct 30, 4:12 PM");
  });

  it("formats numeric dates as MM/DD/YYYY", () => {
    expect(formatDateNumeric(instant)).toBe("10/30/2026");
    expect(formatDateNumeric("2026-03-07")).toBe("03/07/2026");
  });

  it("never produces a day-first date", () => {
    const outputs = [
      formatDateLong(instant),
      formatDate(instant),
      formatDateShort(instant),
      formatDateWeekday(instant),
      formatDateTime(instant),
    ];
    for (const text of outputs) {
      expect(text).not.toMatch(/\b\d{1,2} (Oct|October)\b/);
    }
  });
});

describe("inputs", () => {
  it("treats a date-only string as a calendar day, not shifted by time zone", () => {
    // Parsed naively as UTC midnight, this would show Oct 29 in Baltimore.
    expect(formatDateLong("2026-10-30")).toBe("October 30, 2026");
    expect(formatDateShort("2027-01-01")).toBe("Jan 1");
  });

  it("shows timestamps in Baltimore time", () => {
    // 02:00 UTC on Oct 31 is still Oct 30 in Baltimore.
    expect(formatDateShort("2026-10-31T02:00:00Z")).toBe("Oct 30");
  });

  it("accepts epoch milliseconds", () => {
    expect(formatDate(instant.getTime())).toBe("Oct 30, 2026");
  });

  it("rejects invalid input", () => {
    expect(() => formatDate("not a date")).toThrow(RangeError);
  });
});

describe("todayIso", () => {
  it("is the Baltimore calendar day, not the UTC day", () => {
    // 01:30 UTC on Oct 31 is still the evening of Oct 30 in Baltimore.
    expect(todayIso(new Date("2026-10-31T01:30:00Z"))).toBe("2026-10-30");
    expect(todayIso(new Date("2026-10-31T05:00:00Z"))).toBe("2026-10-31");
  });
});
