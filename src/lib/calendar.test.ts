import { describe, expect, it } from "vitest";
import {
  addMonthsIso,
  groupByDate,
  monthWeeks,
  moveByKey,
  startOfWeek,
  weekDays,
  type CalendarItem,
} from "./calendar";

describe("calendar helpers", () => {
  it("builds whole Sunday-first weeks around the month", () => {
    const weeks = monthWeeks("2026-10-31");
    expect(weeks[0]![0]).toBe("2026-09-27");
    expect(weeks.at(-1)!.at(-1)).toBe("2026-10-31");
    expect(weeks.every((w) => w.length === 7)).toBe(true);
  });
  it("finds the week of a day", () => {
    expect(startOfWeek("2026-10-31")).toBe("2026-10-25");
    expect(weekDays("2026-10-25")).toHaveLength(7);
  });
  it("clamps months", () => {
    expect(addMonthsIso("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsIso("2026-12-15", 1)).toBe("2027-01-15");
  });
  it("maps arrow keys to days", () => {
    expect(moveByKey("2026-10-31", "ArrowRight")).toBe("2026-11-01");
    expect(moveByKey("2026-10-31", "ArrowUp")).toBe("2026-10-24");
    expect(moveByKey("2026-10-31", "a")).toBeNull();
  });
  it("groups by day with timed items first", () => {
    const base = {
      kind: "task",
      time: null,
      ref: "",
      href: null,
      statusKind: "active",
      statusLabel: "Open",
      overdue: false,
      ownerName: null,
    } as const;
    const items: CalendarItem[] = [
      { ...base, id: "1", date: "2026-11-01", title: "B" },
      { ...base, id: "2", date: "2026-11-01", title: "C", time: "9:00 AM" },
    ];
    expect(
      groupByDate(items)
        .get("2026-11-01")!
        .map((i) => i.id),
    ).toEqual(["2", "1"]);
  });
});
