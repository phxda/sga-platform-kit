"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { Tabs } from "@/components/ui/tabs";
import {
  addMonthsIso,
  groupByDate,
  KIND_LABEL,
  monthWeeks,
  moveByKey,
  weekDays,
  type CalendarItem,
} from "@/lib/calendar";
import { cx } from "@/lib/cx";
import {
  addDaysIso,
  formatDateShort,
  formatDate,
  formatDateWeekday,
  formatMonthYear,
} from "@/lib/dates";
import { STATUS_KIND_CLASSES } from "@/lib/status-kinds";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MAX_CHIPS = 3;
const PHONE_QUERY = "(max-width: 639px)";

function subscribePhone(onChange: () => void) {
  const media = window.matchMedia(PHONE_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** One item: kind and time, the title (a link when it opens a record), its status and ID. */
function Entry({
  item,
  showOwner,
}: {
  item: CalendarItem;
  showOwner: boolean;
}) {
  return (
    <li
      data-testid="calendar-entry"
      className="flex min-w-0 flex-col gap-1 px-3 py-2.5"
    >
      <span className="text-caption text-ink-muted">
        {KIND_LABEL[item.kind]}
        {item.time ? ` · ${item.time}` : ""}
        {showOwner && item.ownerName ? ` · ${item.ownerName}` : ""}
      </span>
      {item.href ? (
        <Link
          href={item.href}
          className="min-w-0 break-words font-semibold text-ink-link underline-offset-2 hover:underline"
        >
          {item.title}
        </Link>
      ) : (
        <span className="min-w-0 break-words font-semibold text-ink">
          {item.title}
        </span>
      )}
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusBadge
          kind={item.statusKind}
          label={item.statusLabel}
          size="sm"
        />
        <RecordRef id={item.ref} />
      </span>
    </li>
  );
}

function EntryList({
  items,
  showOwner,
}: {
  items: readonly CalendarItem[];
  showOwner: boolean;
}) {
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => (
        <Entry key={i.id} item={i} showOwner={showOwner} />
      ))}
    </ul>
  );
}

function Chip({ item }: { item: CalendarItem }) {
  const c = STATUS_KIND_CLASSES[item.statusKind];
  return (
    <span
      className={cx(
        "flex w-full min-w-0 items-center gap-1 rounded-control px-1 text-caption",
        c.tint,
        c.fg,
      )}
    >
      <StatusGlyph kind={item.statusKind} size={11} />
      <span className="truncate text-ink">{item.title}</span>
    </span>
  );
}

/**
 * Month, Week, Agenda and the task Lists. `today` is the app's calendar day (Baltimore).
 * Month and Week are keyboard grids: arrow keys move between days (PageUp/PageDown change
 * the month) and Enter on a day shows or focuses its items. Phones open on the Agenda.
 */
export function CalendarViews({
  items,
  today,
  showOwner,
  lists,
}: {
  items: CalendarItem[];
  today: string;
  showOwner: boolean;
  lists: ReactNode;
}) {
  const phone = useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
  const [chosenView, setView] = useState<string | null>(null);
  const view = chosenView ?? (phone ? "agenda" : "month");
  const [focusDay, setFocusDay] = useState(today);
  const [selected, setSelected] = useState(today);
  const root = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef(false);
  const byDate = useMemo(() => groupByDate(items), [items]);

  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    root.current
      ?.querySelector<HTMLElement>(`[data-day="${focusDay}"]`)
      ?.focus();
  }, [focusDay, view]);

  function go(day: string, moveFocus = false) {
    pendingFocus.current = moveFocus;
    setFocusDay(day);
    setSelected(day);
  }

  function onDayKey(e: KeyboardEvent<HTMLElement>, day: string) {
    const next = moveByKey(day, e.key);
    if (!next) return;
    e.preventDefault();
    go(next, true);
  }

  const step = view === "week" ? 7 : 0;
  function shift(direction: 1 | -1) {
    go(
      step
        ? addDaysIso(focusDay, step * direction)
        : addMonthsIso(focusDay, direction),
    );
  }

  const heading =
    view === "month"
      ? formatMonthYear(focusDay)
      : (() => {
          const days = weekDays(focusDay);
          return `${formatDateShort(days[0]!)} to ${formatDate(days[6]!)}`;
        })();

  const nav = (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="secondary"
        onClick={() => shift(-1)}
        aria-label={view === "month" ? "Previous month" : "Previous week"}
      >
        <ChevronLeftIcon aria-hidden="true" />
      </Button>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => shift(1)}
        aria-label={view === "month" ? "Next month" : "Next week"}
      >
        <ChevronRightIcon aria-hidden="true" />
      </Button>
      <Button size="sm" variant="quiet" onClick={() => go(today)}>
        Today
      </Button>
      <h2
        aria-live="polite"
        className="font-display text-lead font-semibold text-ink"
      >
        {heading}
      </h2>
    </div>
  );

  const month = (
    <div ref={root}>
      {nav}
      <div
        role="grid"
        aria-label={`Month of ${formatMonthYear(focusDay)}`}
        className="overflow-hidden rounded-panel border border-line bg-surface"
      >
        <div
          role="row"
          className="grid grid-cols-7 border-b border-line bg-surface-sunken"
        >
          {WEEKDAYS.map((d) => (
            <div
              key={d}
              role="columnheader"
              className="px-1 py-1.5 text-center text-caption font-semibold text-ink-muted"
            >
              {d}
            </div>
          ))}
        </div>
        {monthWeeks(focusDay).map((week) => (
          <div
            key={week[0]}
            role="row"
            className="grid grid-cols-7 border-b border-line last:border-b-0"
          >
            {week.map((day) => {
              const list = byDate.get(day) ?? [];
              const inMonth = day.slice(0, 7) === focusDay.slice(0, 7);
              return (
                <div
                  key={day}
                  role="gridcell"
                  aria-selected={day === selected}
                  className="min-w-0 border-r border-line last:border-r-0"
                >
                  <button
                    type="button"
                    data-day={day}
                    tabIndex={day === focusDay ? 0 : -1}
                    aria-label={`${formatDateWeekday(day)}, ${list.length} ${list.length === 1 ? "item" : "items"}`}
                    aria-current={day === today ? "date" : undefined}
                    onClick={() => go(day)}
                    onKeyDown={(e) => onDayKey(e, day)}
                    className={cx(
                      "flex min-h-14 w-full min-w-0 flex-col items-start gap-1 p-1 text-left transition-colors sm:min-h-24 sm:p-1.5",
                      day === selected
                        ? "bg-surface-selected"
                        : "hover:bg-surface-hover",
                      !inMonth && "text-ink-subtle",
                    )}
                  >
                    <span
                      className={cx(
                        "inline-flex h-6 min-w-6 items-center justify-center rounded-control px-1 text-table font-semibold",
                        day === today
                          ? "bg-brand text-on-brand"
                          : inMonth
                            ? "text-ink"
                            : "text-ink-subtle",
                      )}
                    >
                      {Number(day.slice(8))}
                    </span>
                    {list.length > 0 && (
                      <span className="text-caption font-semibold text-ink-muted sm:hidden">
                        {list.length}
                      </span>
                    )}
                    <span className="hidden w-full min-w-0 flex-col gap-0.5 sm:flex">
                      {list.slice(0, MAX_CHIPS).map((i) => (
                        <Chip key={i.id} item={i} />
                      ))}
                      {list.length > MAX_CHIPS && (
                        <span className="text-caption text-ink-muted">
                          +{list.length - MAX_CHIPS} more
                        </span>
                      )}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <Panel className="mt-4" aria-labelledby="day-detail">
        <PanelHeading
          id="day-detail"
          aside={`${(byDate.get(selected) ?? []).length}`}
        >
          {formatDateWeekday(selected)}
        </PanelHeading>
        {(byDate.get(selected) ?? []).length === 0 ? (
          <p className="px-4 py-3 text-ink-muted sm:px-5">Nothing scheduled.</p>
        ) : (
          <EntryList items={byDate.get(selected)!} showOwner={showOwner} />
        )}
      </Panel>
    </div>
  );

  const week = (
    <div ref={root}>
      {nav}
      <div
        role="group"
        aria-label="Week"
        className="grid grid-cols-1 gap-3 sm:grid-cols-7 sm:gap-2"
      >
        {weekDays(focusDay).map((day) => {
          const list = byDate.get(day) ?? [];
          return (
            <section
              key={day}
              aria-label={formatDateWeekday(day)}
              className={cx(
                "min-w-0 rounded-panel border bg-surface",
                day === today ? "border-brand" : "border-line",
              )}
            >
              <button
                type="button"
                data-day={day}
                tabIndex={day === focusDay ? 0 : -1}
                aria-current={day === today ? "date" : undefined}
                onClick={() => {
                  setFocusDay(day);
                  setSelected(day);
                  root.current
                    ?.querySelector<HTMLElement>(`[data-entries="${day}"] a`)
                    ?.focus();
                }}
                onKeyDown={(e) => onDayKey(e, day)}
                className="flex w-full items-baseline justify-between gap-2 rounded-t-panel border-b border-line bg-surface-sunken px-3 py-2 text-left text-table font-semibold text-ink"
              >
                <span>{formatDateWeekday(day)}</span>
                {day === today && (
                  <span className="text-caption text-ink-muted">Today</span>
                )}
              </button>
              <div data-entries={day}>
                {list.length === 0 ? (
                  <p className="px-3 py-2.5 text-caption text-ink-muted">
                    Nothing scheduled.
                  </p>
                ) : (
                  <EntryList items={list} showOwner={showOwner} />
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );

  const overdue = items
    .filter((i) => i.overdue)
    .sort((a, b) => a.date.localeCompare(b.date));
  const upcomingDays = [...byDate.keys()].filter((d) => d >= today).sort();
  const agenda = (
    <div className="flex flex-col gap-4">
      {overdue.length > 0 && (
        <Panel aria-labelledby="agenda-overdue">
          <PanelHeading id="agenda-overdue" aside={`${overdue.length}`}>
            Overdue
          </PanelHeading>
          <EntryList items={overdue} showOwner={showOwner} />
        </Panel>
      )}
      {upcomingDays.length === 0 ? (
        <EmptyState title="Nothing coming up">
          Task and follow-up deadlines, initiative target dates and meetings
          show here.
        </EmptyState>
      ) : (
        upcomingDays.map((day) => (
          <Panel key={day} aria-labelledby={`agenda-${day}`}>
            <PanelHeading
              id={`agenda-${day}`}
              aside={day === today ? "Today" : undefined}
            >
              {formatDateWeekday(day)}
            </PanelHeading>
            <EntryList items={byDate.get(day)!} showOwner={showOwner} />
          </Panel>
        ))
      )}
    </div>
  );

  return (
    <Tabs
      label="Calendar views"
      value={view}
      onValueChange={setView}
      items={[
        { value: "month", label: "Month", content: month },
        { value: "week", label: "Week", content: week },
        { value: "agenda", label: "Agenda", content: agenda },
        { value: "lists", label: "Lists", content: lists },
      ]}
    />
  );
}
