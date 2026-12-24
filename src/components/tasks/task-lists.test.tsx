import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { todayIso } from "@/lib/dates";
import type { TaskRow } from "@/server/queries/tasks";
import { TaskLists } from "./task-lists";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/actions/tasks", () => ({ setTaskStatus: vi.fn() }));

afterEach(cleanup);

const base = {
  details: null,
  status: "open" as const,
  closedAt: null,
  ownerId: "m1",
  ownerName: "Ada Owner",
  createdBy: null,
  contact: null,
  department: null,
};
// One next action on an initiative and one follow-up on a communication, both due Nov 5.
const tasks: TaskRow[] = [
  {
    ...base,
    id: "1",
    ref: "TSK-0001",
    title: "Send agenda",
    dueDate: "2026-11-05",
    initiative: { id: "i", ref: "INI-0001", title: "Dining" },
    communication: null,
  },
  {
    ...base,
    id: "2",
    ref: "TSK-0002",
    title: "Call back the dean",
    dueDate: "2026-11-05",
    initiative: null,
    communication: { id: "c", ref: "COM-0001", subject: "Meeting" },
  },
];

function lists(now: string) {
  render(
    <TaskLists
      tasks={tasks}
      today={todayIso(new Date(now))}
      showOwner={false}
    />,
  );
  return {
    upcoming: screen
      .queryAllByTestId("task-item")
      .filter((el) => screen.queryByTestId("tasks-upcoming")?.contains(el)),
    overdue: screen.queryByTestId("tasks-overdue"),
  };
}

describe("initiative- and communication-linked tasks with a fixed clock", () => {
  it("list both as Upcoming on the due date, with their linked record", () => {
    const { upcoming, overdue } = lists("2026-11-05T23:00:00-05:00");
    expect(upcoming).toHaveLength(2);
    expect(overdue).toBeNull();
    expect(screen.getByText("INI-0001")).toBeTruthy();
    expect(screen.getByText("COM-0001")).toBeTruthy();
  });

  it("list both as Overdue, with a badge, the day after", () => {
    const { upcoming, overdue } = lists("2026-11-06T09:00:00-05:00");
    expect(upcoming).toHaveLength(0);
    const items = within(overdue!).getAllByTestId("task-item");
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText("Overdue")).toBeTruthy();
  });
});
