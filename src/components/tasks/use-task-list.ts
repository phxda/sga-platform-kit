"use client";

import { startTransition, useOptimistic, useState, useTransition } from "react";
import { setTaskStatus } from "@/server/actions/tasks";
import type { TaskRow } from "@/server/queries/tasks";

/**
 * Tasks as the person has just left them: a ticked or added one shows at once and goes back
 * if the save fails. `onSaved` runs together with the server's refreshed list, so a message
 * never disagrees with the list beside it.
 */
export function useTaskList(tasks: TaskRow[]) {
  const [shown, put] = useOptimistic(tasks, (current, next: TaskRow) =>
    current.some((t) => t.id === next.id)
      ? current.map((t) => (t.id === next.id ? next : t))
      : [...current, next],
  );
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function setStatus(
    task: TaskRow,
    status: "open" | "done",
    onSaved?: () => void,
  ) {
    start(async () => {
      put({
        ...task,
        status,
        closedAt: status === "done" ? new Date().toISOString() : null,
      });
      try {
        const result = await setTaskStatus({ id: task.id, status });
        if (!result.ok) return setError(result.error.message);
      } catch {
        return setError(
          "Something went wrong. Nothing was changed; try again.",
        );
      }
      startTransition(() => {
        setError(null);
        onSaved?.();
      });
    });
  }

  /** Mark done or reopen, whichever it isn't. */
  const toggle = (task: TaskRow) =>
    setStatus(task, task.status === "done" ? "open" : "done");

  return { shown, put, pending, error, setStatus, toggle };
}
