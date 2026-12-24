// Task and follow-up lists (task 3.5). Client-safe: no server imports.
// A task is overdue when it is open and its due date is before today in SGA's time zone,
// i.e. from the day after the due date (D6; ARCHITECTURE.md 8, `tasks`).

export type TaskStatus = "open" | "done" | "cancelled";

export type TaskLike = {
  status: TaskStatus;
  dueDate: string; // "2026-10-30"
};

type TaskLinks = {
  initiative: { ref: string } | null;
  communication: { ref: string } | null;
  contact: { ref: string } | null;
  department: { ref: string } | null;
};

/** The records a task belongs to, the one to open first; empty for a standalone task. */
export function taskRecords(task: TaskLinks): { ref: string; href: string }[] {
  return (
    [
      [task.initiative, "initiatives"],
      [task.communication, "communications"],
      [task.contact, "contacts"],
      [task.department, "departments"],
    ] as const
  ).flatMap(([record, path]) =>
    record ? [{ ref: record.ref, href: `/${path}/${record.ref}` }] : [],
  );
}

export function isOverdue(task: TaskLike, today: string): boolean {
  return task.status === "open" && task.dueDate < today;
}

/** Upcoming (open, due today or later), Overdue (open, past due) and Completed (done). */
export function partitionTasks<
  T extends TaskLike & { closedAt?: string | null },
>(tasks: readonly T[], today: string) {
  const byDue = (a: T, b: T) => a.dueDate.localeCompare(b.dueDate);
  const upcoming = tasks
    .filter((t) => t.status === "open" && t.dueDate >= today)
    .sort(byDue);
  const overdue = tasks.filter((t) => isOverdue(t, today)).sort(byDue);
  const completed = tasks
    .filter((t) => t.status === "done")
    .sort((a, b) => (b.closedAt ?? "").localeCompare(a.closedAt ?? ""));
  return { upcoming, overdue, completed };
}
