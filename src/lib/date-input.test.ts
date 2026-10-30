import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  fromIso,
  parseDateInput,
  toIso,
  weekdayOf,
} from "./date-input";

const today = { year: 2026, month: 10, day: 30 };

describe("parseDateInput", () => {
  it.each([
    ["Fri, Nov 6", "2026-11-06"],
    ["Nov 6, 2026", "2026-11-06"],
    ["November 6", "2026-11-06"],
    ["november 6th, 2027", "2027-11-06"],
    ["11/6/2026", "2026-11-06"],
    ["11/6", "2026-11-06"],
    ["10/30/26", "2026-10-30"],
    ["Feb 29, 2028", "2028-02-29"],
  ])("reads %s as %s", (text, iso) => {
    expect(parseDateInput(text, today)).toBe(iso);
  });

  it.each([
    "",
    "6 Nov",
    "30/10/2026",
    "Feb 30",
    "Foo 3",
    "13/1/2026",
    "2026-11-06",
  ])("rejects %j", (text) => {
    expect(parseDateInput(text, today)).toBeNull();
  });
});

describe("calendar math", () => {
  it("round-trips ISO days", () => {
    expect(toIso(fromIso("2026-10-30")!)).toBe("2026-10-30");
    expect(fromIso("2026-02-30")).toBeNull();
  });
  it("moves across month and year ends", () => {
    expect(toIso(addDays({ year: 2026, month: 12, day: 31 }, 1))).toBe(
      "2027-01-01",
    );
    expect(toIso(addMonths({ year: 2026, month: 1, day: 31 }, 1))).toBe(
      "2026-02-28",
    );
    expect(toIso(addMonths({ year: 2026, month: 1, day: 15 }, -1))).toBe(
      "2025-12-15",
    );
  });
  it("knows the weekday", () => {
    expect(weekdayOf({ year: 2026, month: 10, day: 30 })).toBe(5); // Friday
  });
});
