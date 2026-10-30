"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { DragHandleDots2Icon } from "@radix-ui/react-icons";
import Link from "next/link";
import {
  startTransition,
  useOptimistic,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { AbandonDialog } from "@/components/initiatives/abandon-button";
import { CompleteDialog } from "@/components/initiatives/complete-dialog";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { cx } from "@/lib/cx";
import { formatDateShort } from "@/lib/dates";
import { untilText } from "@/lib/initiative-page";
import { moveRule, type MoveRule } from "@/lib/initiative-views";
import { editInitiativeField } from "@/server/actions/initiative-page";
import type {
  InitiativeListRow,
  InitiativeStatusOption,
} from "@/server/queries/initiative-list";

type Outcome = { id: string; label: string };

const INSTRUCTIONS =
  "To pick up an initiative, press space or enter on its Move button. Use the left and right arrow keys to choose a column, then press space or enter to drop it. Press escape to cancel.";

function CardBody({
  row,
  today,
  dragging = false,
}: {
  row: InitiativeListRow;
  today: string;
  dragging?: boolean;
}) {
  const late = row.closedAt === null && row.targetDate < today;
  return (
    <div
      className={cx(
        "flex flex-col gap-1.5 rounded-panel border border-line bg-surface p-3",
        dragging && "shadow-popover",
      )}
    >
      <RecordRef id={row.ref} />
      <Link
        href={`/initiatives/${row.ref}`}
        className="text-table font-semibold text-ink-link underline-offset-2 hover:underline"
      >
        {row.title}
      </Link>
      <p className="text-caption text-ink-muted">
        {row.leads.length ? row.leads.join(", ") : "No lead assigned"}
      </p>
      <p className="text-caption text-ink-muted tabular-nums">
        Target {formatDateShort(row.targetDate)}
        {row.closedAt === null && (
          <>
            , {untilText(row.targetDate, today)}
            {late && <span className="sr-only"> (past the target date)</span>}
          </>
        )}
      </p>
    </div>
  );
}

function Card({
  row,
  today,
  movable,
}: {
  row: InitiativeListRow;
  today: string;
  movable: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: row.id,
    disabled: !movable,
  });
  // The grip works for pointer and keyboard; a mouse can also take hold of the card itself.
  const onCardPointerDown = (event: PointerEvent<HTMLLIElement>) => {
    if (event.pointerType === "mouse") listeners?.onPointerDown?.(event);
  };
  return (
    <li
      ref={setNodeRef}
      data-testid="kanban-card"
      data-ref={row.ref}
      onPointerDown={movable ? onCardPointerDown : undefined}
      className={cx("relative list-none", isDragging && "opacity-40")}
    >
      <CardBody row={row} today={today} />
      {movable && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Move ${row.ref}, ${row.title}`}
          className="absolute top-2 right-2 inline-flex size-8 cursor-grab touch-none items-center justify-center rounded-control text-ink-subtle hover:bg-surface-hover hover:text-ink active:cursor-grabbing"
        >
          <DragHandleDots2Icon aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

function Column({
  status,
  rows,
  today,
  dragging,
  rule,
}: {
  status: InitiativeStatusOption;
  rows: InitiativeListRow[];
  today: string;
  /** The card being dragged, if any. */
  dragging: InitiativeListRow | null;
  /** Whether that card may land here. */
  rule: MoveRule | null;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status.id });
  const blocked = rule !== null && !rule.allowed;
  const reason = rule && !rule.allowed ? rule.reason : null;
  return (
    <section
      ref={setNodeRef}
      aria-label={`${status.label}, ${rows.length} ${rows.length === 1 ? "initiative" : "initiatives"}`}
      data-testid="kanban-column"
      data-status={status.label}
      className={cx(
        "flex w-72 shrink-0 flex-col gap-2 rounded-panel border bg-surface-sunken p-2 transition-colors duration-150",
        isOver && !blocked && "border-brand bg-surface-selected",
        isOver && blocked && "border-dashed border-line-strong",
        !isOver && "border-line",
        dragging && blocked && "opacity-60",
      )}
    >
      <header className="flex items-center justify-between gap-2 px-1 py-1">
        <StatusBadge kind={status.kind} label={status.label} bare />
        <span className="text-caption text-ink-muted tabular-nums">
          {rows.length}
        </span>
      </header>
      {dragging && isOver && reason && (
        <p className="px-1 text-caption text-ink-muted">{reason}</p>
      )}
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <Card
            key={row.id}
            row={row}
            today={today}
            movable={row.canEdit || row.canAbandon}
          />
        ))}
      </ul>
      {rows.length === 0 && (
        <p className="px-1 py-2 text-caption text-ink-subtle">No initiatives</p>
      )}
    </section>
  );
}

/** Phones: a list grouped by status instead of columns. */
function GroupedList({
  statuses,
  byStatus,
  today,
}: {
  statuses: InitiativeStatusOption[];
  byStatus: Map<string, InitiativeListRow[]>;
  today: string;
}) {
  const groups = statuses.filter((s) => (byStatus.get(s.id) ?? []).length > 0);
  if (groups.length === 0) return null;
  return (
    <div data-testid="kanban-grouped" className="md:hidden">
      {groups.map((status) => {
        const rows = byStatus.get(status.id) ?? [];
        return (
          <section key={status.id} aria-label={status.label}>
            <h3 className="flex items-center justify-between gap-2 bg-surface-sunken px-4 py-1.5 text-table font-semibold">
              <StatusBadge kind={status.kind} label={status.label} bare />
              <span className="text-caption text-ink-muted tabular-nums">
                {rows.length}
              </span>
            </h3>
            <ul>
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-col gap-0.5 border-b border-line px-4 py-2.5 last:border-b-0"
                >
                  <RecordRef id={row.ref} />
                  <Link
                    href={`/initiatives/${row.ref}`}
                    className="text-table font-semibold text-ink-link underline-offset-2 hover:underline"
                  >
                    {row.title}
                  </Link>
                  <p className="text-caption text-ink-muted">
                    {row.leads.length
                      ? row.leads.join(", ")
                      : "No lead assigned"}
                    {" · "}
                    <span className="tabular-nums">
                      Target {formatDateShort(row.targetDate)}
                      {row.closedAt === null &&
                        `, ${untilText(row.targetDate, today)}`}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/**
 * The Kanban view: one column per status. Cards move by dragging or from the keyboard (the
 * Move button: space, arrow keys, space). Every move goes through the same rules as the
 * initiative page: completing asks for an outcome, abandoning goes through the Abandon
 * flow (D7), and a column that would bypass either does not accept the card.
 */
export function InitiativeKanban({
  rows,
  statuses,
  outcomes,
  abandonStatusId,
  today,
}: {
  rows: InitiativeListRow[];
  statuses: InitiativeStatusOption[];
  outcomes: Outcome[];
  abandonStatusId: string | null;
  today: string;
}) {
  const toast = useToast();
  const [shown, setShown] = useOptimistic(
    rows,
    (current, move: { id: string; statusId: string }) =>
      current.map((r) =>
        r.id === move.id ? { ...r, statusId: move.statusId } : r,
      ),
  );
  const [active, setActive] = useState<InitiativeListRow | null>(null);
  const [completing, setCompleting] = useState<{
    row: InitiativeListRow;
    status: InitiativeStatusOption;
  } | null>(null);
  const [abandoning, setAbandoning] = useState<InitiativeListRow | null>(null);
  // Where the keyboard has taken the card: arrow keys count from here, not from the last
  // measured `over`, which lags a frame behind fast key presses.
  const cursor = useRef<string | null>(null);

  const statusById = new Map(statuses.map((s) => [s.id, s]));
  const byStatus = new Map<string, InitiativeListRow[]>();
  for (const row of shown)
    byStatus.set(row.statusId, [...(byStatus.get(row.statusId) ?? []), row]);
  // Archived statuses get a column only while an initiative still uses one.
  const columns = statuses.filter(
    (s) => !s.isArchived || (byStatus.get(s.id) ?? []).length > 0,
  );

  const ruleFor = (row: InitiativeListRow, to: InitiativeStatusOption) => {
    const from = statusById.get(row.statusId);
    if (!from) return null;
    return moveRule({
      from,
      to,
      canEdit: row.canEdit,
      canAbandon: row.canAbandon,
      abandonStatusId,
    });
  };

  // Arrow keys hop between columns (the default moves 25px at a time).
  const coordinateGetter: KeyboardCoordinateGetter = (
    event,
    { context: { droppableRects, droppableContainers } },
  ) => {
    const step =
      event.code === "ArrowRight" ? 1 : event.code === "ArrowLeft" ? -1 : 0;
    if (!step) return undefined;
    event.preventDefault();
    const ids = droppableContainers
      .getEnabled()
      .filter((c) => droppableRects.has(c.id))
      .sort(
        (a, b) =>
          (droppableRects.get(a.id)?.left ?? 0) -
          (droppableRects.get(b.id)?.left ?? 0),
      )
      .map((c) => c.id);
    const at = ids.indexOf(cursor.current ?? "");
    const target = ids[Math.min(ids.length - 1, Math.max(0, at + step))];
    const rect = target === undefined ? undefined : droppableRects.get(target);
    if (target !== undefined) cursor.current = String(target);
    return rect ? { x: rect.left + 8, y: rect.top + 8 } : undefined;
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter }),
  );

  function rowOf(id: unknown) {
    return shown.find((r) => r.id === id) ?? null;
  }

  const announcements: Announcements = {
    onDragStart({ active: a }) {
      const row = rowOf(a.id);
      const status = row && statusById.get(row.statusId);
      return row
        ? `Picked up ${row.ref}, ${row.title}, from ${status?.label ?? "its column"}.`
        : undefined;
    },
    onDragOver({ active: a, over }) {
      const row = rowOf(a.id);
      const to = over && statusById.get(String(over.id));
      if (!row || !to) return undefined;
      if (row.statusId === to.id)
        return `${row.ref} is in ${to.label}, where it started.`;
      const rule = ruleFor(row, to);
      if (rule && !rule.allowed) return `${to.label}: ${rule.reason}.`;
      return `${row.ref} is over ${to.label}.`;
    },
    onDragEnd({ active: a, over }) {
      const row = rowOf(a.id);
      const to = over && statusById.get(String(over.id));
      if (!row || !to) return `${row?.ref ?? "The card"} was not moved.`;
      const rule = ruleFor(row, to);
      return rule?.allowed
        ? `Dropped ${row.ref} on ${to.label}.`
        : `${row.ref} was not moved. ${rule?.reason ?? ""}`;
    },
    onDragCancel({ active: a }) {
      return `Move cancelled. ${rowOf(a.id)?.ref ?? "The card"} stays where it was.`;
    },
  };

  function save(
    row: InitiativeListRow,
    to: InitiativeStatusOption,
    undoTo: InitiativeStatusOption | null,
  ) {
    startTransition(async () => {
      setShown({ id: row.id, statusId: to.id });
      const result = await editInitiativeField({
        id: row.id,
        field: "status",
        statusId: to.id,
        outcomeId: "",
        outcomeExplanation: "",
        // Moving back to Completed (Undo) keeps the outcome it already had.
        ...(to.kind === "done" && row.outcomeId
          ? {
              outcomeId: row.outcomeId,
              outcomeExplanation: row.outcomeExplanation ?? "",
            }
          : {}),
      });
      if (!result.ok) {
        toast.show({
          title: `${row.ref} wasn't moved`,
          description: result.error.message,
        });
        return;
      }
      toast.show({
        title: `${row.ref} moved to ${to.label}`,
        onUndo: undoTo ? () => save(row, undoTo, null) : undefined,
      });
    });
  }

  function onDragEnd({ active: a, over }: DragEndEvent) {
    setActive(null);
    const row = rowOf(a.id);
    const to = over ? statusById.get(String(over.id)) : undefined;
    if (!row || !to) return;
    const rule = ruleFor(row, to);
    if (!rule) return;
    if (!rule.allowed) {
      if (row.statusId !== to.id)
        toast.show({
          title: `${row.ref} can't move to ${to.label}`,
          description: rule.reason,
        });
      return;
    }
    const from = statusById.get(row.statusId) ?? null;
    if (rule.via === "outcome") setCompleting({ row, status: to });
    else if (rule.via === "abandon") setAbandoning(row);
    else {
      // Reopening an abandoned initiative has no one-step Undo: abandoning again asks why.
      save(row, to, from && from.kind !== "discontinued" ? from : null);
    }
  }

  function onDragStart({ active: a }: DragStartEvent) {
    const row = rowOf(a.id);
    cursor.current = row?.statusId ?? null;
    setActive(row);
  }

  if (rows.length === 0) return null;

  return (
    <>
      <div className="hidden md:block">
        <DndContext
          id="initiative-kanban"
          sensors={sensors}
          collisionDetection={rectIntersection}
          accessibility={{
            announcements,
            screenReaderInstructions: { draggable: INSTRUCTIONS },
          }}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => setActive(null)}
        >
          <div
            data-testid="kanban-board"
            className="flex gap-3 overflow-x-auto p-3"
          >
            {columns.map((status) => (
              <Column
                key={status.id}
                status={status}
                rows={byStatus.get(status.id) ?? []}
                today={today}
                dragging={active}
                rule={active ? ruleFor(active, status) : null}
              />
            ))}
          </div>
          <DragOverlay dropAnimation={null}>
            {active ? <CardBody row={active} today={today} dragging /> : null}
          </DragOverlay>
        </DndContext>
      </div>
      <GroupedList statuses={columns} byStatus={byStatus} today={today} />

      {completing && (
        <CompleteDialog
          key={completing.row.id}
          open
          onOpenChange={(open) => !open && setCompleting(null)}
          initiative={completing.row}
          status={completing.status}
          outcomes={outcomes}
        />
      )}
      {abandoning && (
        <AbandonDialog
          key={abandoning.id}
          open
          onOpenChange={(open) => !open && setAbandoning(null)}
          initiativeId={abandoning.id}
          initiativeRef={abandoning.ref}
          title={abandoning.title}
          outcomes={outcomes}
        />
      )}
    </>
  );
}
