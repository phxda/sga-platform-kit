"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDateWeekday } from "@/lib/dates";
import { partitionTasks } from "@/lib/tasks";
import { setTaskStatus } from "@/server/actions/tasks";
import type { TaskRow } from "@/server/queries/tasks";

function TaskItem({
  task,
  overdue,
  showOwner,
  pending,
  onToggle,
}: {
  task: TaskRow;
  overdue: boolean;
  showOwner: boolean;
  pending: boolean;
  onToggle: (task: TaskRow) => void;
}) {
  const done = task.status === "done";
  return (
    <li
      data-testid="task-item"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-ink">{task.title}</span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-muted">
          <RecordRef id={task.ref} />
          {task.initiative && (
            <RecordRef
              id={task.initiative.ref}
              href={`/initiatives/${task.initiative.ref}`}
            />
          )}
          {task.communication && (
            <RecordRef
              id={task.communication.ref}
              href={`/communications/${task.communication.ref}`}
            />
          )}
          {showOwner && <span>{task.ownerName}</span>}
        </span>
      </div>
      <div className="flex items-center gap-3">
        {overdue && <StatusBadge kind="attention" label="Overdue" size="sm" />}
        {done && <StatusBadge kind="done" label="Done" size="sm" />}
        <span className="text-table text-ink-muted">
          Due {formatDateWeekday(task.dueDate)}
        </span>
        <Button
          size="sm"
          variant="quiet"
          disabled={pending}
          onClick={() => onToggle(task)}
          aria-label={`${done ? "Reopen" : "Mark done"}: ${task.title}`}
        >
          {done ? "Reopen" : "Mark done"}
        </Button>
      </div>
    </li>
  );
}

/**
 * Upcoming, Overdue and Completed lists. `today` is the app's local day ("2026-10-30"),
 * passed in so the lists are decided by one clock: a task is overdue from the day after
 * its due date.
 */
/** Mark done / Reopen, shared by the lists. */
function useTaskToggle() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle(task: TaskRow) {
    start(async () => {
      const result = await setTaskStatus({
        id: task.id,
        status: task.status === "done" ? "open" : "done",
      });
      if (!result.ok) return setError(result.error.message);
      setError(null);
      router.refresh();
    });
  }
  return { pending, error, toggle };
}

export function TaskLists({
  tasks,
  today,
  showOwner,
}: {
  tasks: TaskRow[];
  today: string;
  showOwner: boolean;
}) {
  const { pending, error, toggle } = useTaskToggle();
  const { upcoming, overdue, completed } = partitionTasks(tasks, today);

  const sections = [
    { id: "upcoming", title: "Upcoming", items: upcoming, isOverdue: false },
    { id: "overdue", title: "Overdue", items: overdue, isOverdue: true },
    { id: "completed", title: "Completed", items: completed, isOverdue: false },
  ];

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <p role="alert" className="text-table text-ink-danger">
          {error}
        </p>
      )}
      {sections.map((s) => (
        <Panel key={s.id} aria-labelledby={`tasks-${s.id}`}>
          <PanelHeading id={`tasks-${s.id}`} aside={`${s.items.length}`}>
            {s.title}
          </PanelHeading>
          {s.items.length === 0 ? (
            <EmptyState title={`No ${s.title.toLowerCase()} items`}>
              {s.id === "completed"
                ? "Finished next actions and follow-ups show here."
                : "Nothing to show."}
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line" data-testid={`tasks-${s.id}`}>
              {s.items.map((t) => (
                <TaskItem
                  key={t.id}
                  task={t}
                  overdue={s.isOverdue}
                  showOwner={showOwner}
                  pending={pending}
                  onToggle={toggle}
                />
              ))}
            </ul>
          )}
        </Panel>
      ))}
    </div>
  );
}

/**
 * One flat list of tasks under a heading: what the calendar page shows when it is opened
 * from a dashboard number (the tasks that number counts).
 */
export function TaskListPanel({
  id,
  title,
  tasks,
  today,
}: {
  id: string;
  title: string;
  tasks: TaskRow[];
  today: string;
}) {
  const { pending, error, toggle } = useTaskToggle();
  return (
    <Panel aria-labelledby={id}>
      <PanelHeading
        id={id}
        aside={<span data-testid="result-count">{tasks.length}</span>}
      >
        {title}
      </PanelHeading>
      {error && (
        <p
          role="alert"
          className="px-4 pt-3 text-table text-ink-danger sm:px-5"
        >
          {error}
        </p>
      )}
      {tasks.length === 0 ? (
        <EmptyState title="Nothing here">
          No follow-ups match these filters.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line" data-testid="tasks-metric">
          {tasks.map((t) => (
            <TaskItem
              key={t.id}
              task={t}
              overdue={t.status === "open" && t.dueDate < today}
              showOwner
              pending={pending}
              onToggle={toggle}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}
