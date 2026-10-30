import { describe, expect, it } from "vitest";
import { todayIso } from "./dates";
import { isOverdue, partitionTasks, type TaskStatus } from "./tasks";

const t = (id: string, dueDate: string, status: TaskStatus = "open") => ({
  id,
  dueDate,
  status,
  closedAt: status === "done" ? `${dueDate}T12:00:00Z` : null,
});

describe("overdue is the day after the due date", () => {
  const tasks = [t("a", "2026-11-05"), t("b", "2026-11-05", "done")];

  it("is Upcoming on its due date", () => {
    const today = todayIso(new Date("2026-11-05T22:00:00-05:00"));
    expect(today).toBe("2026-11-05");
    expect(isOverdue(tasks[0]!, today)).toBe(false);
    expect(partitionTasks(tasks, today).upcoming.map((x) => x.id)).toEqual([
      "a",
    ]);
  });

  it("is Overdue the next day, at the first minute after local midnight", () => {
    const today = todayIso(new Date("2026-11-06T00:01:00-05:00"));
    expect(today).toBe("2026-11-06");
    const lists = partitionTasks(tasks, today);
    expect(lists.overdue.map((x) => x.id)).toEqual(["a"]);
    expect(lists.upcoming).toEqual([]);
  });

  it("never marks done or cancelled tasks overdue", () => {
    expect(isOverdue(t("c", "2026-01-01", "done"), "2026-11-06")).toBe(false);
    expect(isOverdue(t("d", "2026-01-01", "cancelled"), "2026-11-06")).toBe(
      false,
    );
    expect(
      partitionTasks([t("b", "2026-11-05", "done")], "2026-11-06").completed,
    ).toHaveLength(1);
  });
});
