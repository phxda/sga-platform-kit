"use client";

import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@radix-ui/react-icons";
import * as Popover from "@radix-ui/react-popover";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import {
  addDays,
  addMonths,
  daysInMonth,
  fromIso,
  parseDateInput,
  toIso,
  weekdayOf,
  type Ymd,
} from "@/lib/date-input";
import {
  formatDateLong,
  formatDateNumeric,
  formatDateShort,
  formatDateWeekdayYear,
} from "@/lib/dates";
import { IconButton } from "./button";
import { Field, inputClass } from "./field";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function todayYmd(): Ymd {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(new Date());
  return fromIso(parts) ?? { year: 2026, month: 1, day: 1 };
}

function Calendar({
  value,
  onSelect,
}: {
  value: Ymd | null;
  onSelect: (ymd: Ymd) => void;
}) {
  const [focused, setFocused] = useState<Ymd>(value ?? todayYmd());
  const gridRef = useRef<HTMLDivElement>(null);
  // Focus follows the day on open and on keyboard moves, not when the month buttons are used.
  const moveFocus = useRef(true);
  const today = todayYmd();

  useEffect(() => {
    if (!moveFocus.current) return;
    gridRef.current
      ?.querySelector<HTMLButtonElement>('button[tabindex="0"]')
      ?.focus();
    // Move DOM focus only when the focused day changes.
  }, [focused.year, focused.month, focused.day]);

  const leading = weekdayOf({ ...focused, day: 1 });
  const total = daysInMonth(focused.year, focused.month);
  const cells: (number | null)[] = [
    ...Array<null>(leading).fill(null),
    ...Array.from({ length: total }, (_, i) => i + 1),
  ];

  function onKeyDown(event: React.KeyboardEvent) {
    const moves: Record<string, () => Ymd> = {
      ArrowLeft: () => addDays(focused, -1),
      ArrowRight: () => addDays(focused, 1),
      ArrowUp: () => addDays(focused, -7),
      ArrowDown: () => addDays(focused, 7),
      PageUp: () => addMonths(focused, -1),
      PageDown: () => addMonths(focused, 1),
      Home: () => addDays(focused, -weekdayOf(focused)),
      End: () => addDays(focused, 6 - weekdayOf(focused)),
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      moveFocus.current = true;
      setFocused(move());
    }
  }

  return (
    <div onKeyDown={onKeyDown}>
      <div className="mb-2 flex items-center justify-between">
        <IconButton
          aria-label="Previous month"
          size="sm"
          onClick={() => {
            moveFocus.current = false;
            setFocused(addMonths(focused, -1));
          }}
        >
          <ChevronLeftIcon aria-hidden="true" />
        </IconButton>
        <div
          aria-live="polite"
          className="font-display text-lead font-semibold text-ink"
        >
          {MONTH_NAMES[focused.month - 1]} {focused.year}
        </div>
        <IconButton
          aria-label="Next month"
          size="sm"
          onClick={() => {
            moveFocus.current = false;
            setFocused(addMonths(focused, 1));
          }}
        >
          <ChevronRightIcon aria-hidden="true" />
        </IconButton>
      </div>
      <div
        ref={gridRef}
        role="grid"
        aria-label={`${MONTH_NAMES[focused.month - 1]} ${focused.year}`}
        className="grid grid-cols-7 gap-0.5"
      >
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            role="columnheader"
            className="py-1 text-center text-caption font-semibold text-ink-muted"
          >
            {day}
          </div>
        ))}
        {cells.map((day, index) => {
          if (day === null)
            return <div key={`blank-${index}`} role="gridcell" />;
          const ymd = { year: focused.year, month: focused.month, day };
          const iso = toIso(ymd);
          const isSelected = value !== null && toIso(value) === iso;
          const isToday = toIso(today) === iso;
          return (
            <div key={iso} role="gridcell" aria-selected={isSelected}>
              <button
                type="button"
                tabIndex={day === focused.day ? 0 : -1}
                aria-label={formatDateLong(iso)}
                aria-current={isToday ? "date" : undefined}
                onClick={() => onSelect(ymd)}
                className={cx(
                  "h-9 w-full rounded-control text-table tabular-nums transition-colors duration-150",
                  isSelected
                    ? "bg-brand font-semibold text-on-brand"
                    : "text-ink hover:bg-surface-hover",
                  isToday &&
                    !isSelected &&
                    "border border-line-strong font-semibold",
                )}
              >
                {day}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Text entry ("Fri, Nov 6, 2026") plus a calendar popover. `value` is an ISO day
 * ("2026-11-06") or null. A date typed without a year keeps the year of the value it replaces.
 */
export function DatePicker({
  label,
  value,
  onValueChange,
  required,
  hint,
  error,
  id,
  warnPast = false,
}: {
  label: string;
  value: string | null;
  onValueChange: (value: string | null) => void;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  id?: string;
  /** Due and target dates: says when the date is in the past, without blocking the save. */
  warnPast?: boolean;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const [text, setText] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(false);
  const current = value ? fromIso(value) : null;
  const today = toIso(todayYmd());
  const shown = text ?? (value ? formatDateWeekdayYear(value) : "");

  function commit() {
    if (text === null) return;
    if (text.trim() === "") {
      onValueChange(null);
      setInvalid(false);
    } else {
      const iso = parseDateInput(text, (current ?? todayYmd()).year);
      if (iso) {
        onValueChange(iso);
        setInvalid(false);
      } else {
        setInvalid(true);
        return; // keep the text so it can be corrected
      }
    }
    setText(null);
  }

  const message =
    error ??
    (invalid
      ? `Enter a date like ${formatDateShort(today)} or ${formatDateNumeric(today)}.`
      : undefined);
  const past = warnPast && value !== null && value < today;
  const note =
    hint || past ? (
      <>
        {hint}
        {past && (
          <span
            role="status"
            className="block font-medium text-status-attention"
          >
            This date is in the past.
          </span>
        )}
      </>
    ) : undefined;

  return (
    <Field
      id={fieldId}
      label={label}
      required={required}
      hint={note}
      error={message}
    >
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Anchor asChild>
          <div className="relative">
            <input
              id={fieldId}
              type="text"
              inputMode="text"
              autoComplete="off"
              placeholder={formatDateWeekdayYear(today)}
              value={shown}
              aria-invalid={message ? true : undefined}
              aria-describedby={
                [note && `${fieldId}-hint`, message && `${fieldId}-error`]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              onChange={(event) => setText(event.target.value)}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === "Enter") commit();
                if (event.key === "ArrowDown" && event.altKey) setOpen(true);
              }}
              className={cx(inputClass, "h-10 pr-11")}
            />
            <Popover.Trigger asChild>
              <button
                type="button"
                aria-label="Open calendar"
                className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-control text-ink-muted hover:bg-surface-hover hover:text-ink"
              >
                <CalendarIcon aria-hidden="true" />
              </button>
            </Popover.Trigger>
          </div>
        </Popover.Anchor>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={6}
            aria-label={`${label} calendar`}
            className="z-50 w-72 rounded-sheet border border-line bg-surface-raised p-3 shadow-popover"
          >
            <Calendar
              value={current}
              onSelect={(ymd) => {
                onValueChange(toIso(ymd));
                setText(null);
                setInvalid(false);
                setOpen(false);
              }}
            />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </Field>
  );
}
