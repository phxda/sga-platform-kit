"use client";

import { useState } from "react";
import { PersonChip } from "@/components/ui/avatar";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { useToast } from "@/components/ui/toast";
import { cx } from "@/lib/cx";
import { formatDateWeekday } from "@/lib/dates";
import { daysBetween } from "@/lib/initiative-page";
import { isOverdue } from "@/lib/tasks";
import type { TaskLink } from "@/lib/schemas/tasks";
import type { TaskRow } from "@/server/queries/tasks";
import { AddNextAction } from "./add-next-action";
import { useTaskList } from "./use-task-list";

/**
 * A record's next actions with the person responsible and the deadline (spec: "Next
 * action(s) – Persons responsible for each and deadlines"). Open ones first by due date,
 * overdue ones marked; done ones counted and listed after. A checkbox marks one done, with
 * Undo. `canToggle(task)` decides who sees the checkbox; RLS decides regardless.
 */
export function NextActionList({
  tasks,
  today,
  members,
  defaultOwnerId,
  link,
  canAdd,
  editableIds,
}: {
  tasks: TaskRow[];
  today: string;
  members: { id: string; name: string }[];
  defaultOwnerId: string | null;
  link: TaskLink;
  canAdd: boolean;
  /** Tasks this person may mark done or reopen. */
  editableIds: string[];
}) {
  const toast = useToast();
  const { shown, put, pending, error, setStatus } = useTaskList(tasks);
  const [showDone, setShowDone] = useState(false);

  const open = shown
    .filter((t) => t.status === "open")
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const done = shown
    .filter((t) => t.status === "done")
    .sort((a, b) => (b.closedAt ?? "").localeCompare(a.closedAt ?? ""));

  function set(task: TaskRow, status: "open" | "done", undo = true) {
    setStatus(task, status, () => {
      if (undo)
        toast.show({
          title:
            status === "done" ? `${task.ref} done` : `${task.ref} reopened`,
          onUndo: () => set(task, status === "done" ? "open" : "done", false),
        });
    });
  }

  const item = (task: TaskRow) => {
    const late = isOverdue(task, today);
    const isDone = task.status === "done";
    const editable = editableIds.includes(task.id);
    return (
      <li
        key={task.id}
        data-testid="next-action"
        className="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 px-4 py-2.5 sm:grid-cols-[auto_1fr_auto] sm:px-5"
      >
        <input
          type="checkbox"
          checked={isDone}
          disabled={!editable || pending}
          onChange={() => set(task, isDone ? "open" : "done")}
          aria-label={`${isDone ? "Reopen" : "Mark done"}: ${task.title}`}
          className="mt-1 size-4 accent-brand disabled:opacity-40"
        />
        <div className="min-w-0">
          <p
            className={
              isDone
                ? "text-body leading-snug text-ink-muted line-through"
                : "text-body leading-snug text-ink"
            }
          >
            {task.title}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <PersonChip name={task.ownerName} />
            {task.ref && <RecordRef id={task.ref} />}
          </p>
        </div>
        <div className="col-start-2 text-table sm:col-start-3 sm:text-right">
          <span className="font-medium text-ink tabular-nums">
            {formatDateWeekday(task.dueDate)}
          </span>
          {late && (
            <span className="flex items-center gap-1 font-semibold text-status-attention sm:justify-end">
              <StatusGlyph kind="attention" size={13} />
              {daysBetween(task.dueDate, today)}{" "}
              {daysBetween(task.dueDate, today) === 1 ? "day" : "days"} late
            </span>
          )}
        </div>
      </li>
    );
  };

  return (
    <Panel aria-labelledby="next-actions">
      <PanelHeading
        id="next-actions"
        aside={
          <span className="tabular-nums">
            {open.length} open, {done.length} done
          </span>
        }
      >
        Next actions
      </PanelHeading>
      {error && (
        <p
          role="alert"
          className="px-4 pt-3 text-table text-ink-danger sm:px-5"
        >
          {error}
        </p>
      )}
      {open.length === 0 && (
        <p
          className={cx(
            "px-4 text-table text-ink-muted sm:px-5",
            canAdd && done.length === 0 ? "pt-3" : "py-3",
          )}
        >
          No open next actions. Add what needs to happen next, who does it and
          by when.
        </p>
      )}
      {open.length > 0 && (
        <ul className="divide-y divide-line">{open.map(item)}</ul>
      )}
      {done.length > 0 && (
        <div className="border-t border-line">
          <button
            type="button"
            aria-expanded={showDone}
            onClick={() => setShowDone((v) => !v)}
            className="w-full px-4 py-2 text-left text-table font-medium text-ink-link hover:bg-surface-hover sm:px-5"
          >
            {showDone ? "Hide" : "Show"} {done.length} done
          </button>
          {showDone && (
            <ul className="divide-y divide-line border-t border-line">
              {done.map(item)}
            </ul>
          )}
        </div>
      )}
      {canAdd && (
        // Under the "No open next actions" line the button follows the sentence; under a
        // list it is a row of its own.
        <div
          className={
            open.length > 0 || done.length > 0
              ? "border-t border-line"
              : undefined
          }
        >
          <AddNextAction
            members={members}
            defaultOwnerId={defaultOwnerId}
            link={link}
            canAdd={canAdd}
            isListed={(ref) => open.some((t) => t.ref === ref)}
            onAdding={(draft) =>
              put({
                ...draft,
                id: "adding",
                ref: "",
                details: null,
                status: "open",
                closedAt: null,
                ownerName:
                  members.find((m) => m.id === draft.ownerId)?.name ?? "",
                initiative: null,
                communication: null,
                contact: null,
                department: null,
                createdBy: null,
              })
            }
          />
        </div>
      )}
    </Panel>
  );
}
