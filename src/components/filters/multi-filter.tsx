"use client";

import { ChevronDownIcon, MagnifyingGlassIcon } from "@radix-ui/react-icons";
import * as Popover from "@radix-ui/react-popover";
import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { inputClass } from "@/components/ui/field-styles";
import { buttonClass } from "@/components/ui/button";
import { cx } from "@/lib/cx";

export type FilterOption = { value: string; label: string };

/** Lists longer than this get a search box. */
const SEARCH_FROM = 8;

/**
 * One dimension of the shared filter bar: a button that opens a checklist. Values within a
 * dimension are "any of" (ARCHITECTURE.md 7). The button shows how many are chosen.
 */
export function MultiFilter({
  label,
  options,
  value,
  onValueChange,
  notApplicable,
}: {
  label: string;
  options: FilterOption[];
  value: string[];
  onValueChange: (value: string[]) => void;
  /** Why this filter does nothing for the list on screen. */
  notApplicable?: string;
}) {
  const [search, setSearch] = useState("");
  const shown = search.trim()
    ? options.filter((o) =>
        o.label.toLowerCase().includes(search.trim().toLowerCase()),
      )
    : options;
  const chosen = value.filter((v) => options.some((o) => o.value === v));

  function toggle(option: string, checked: boolean) {
    const next = checked
      ? [...value.filter((v) => v !== option), option]
      : value.filter((v) => v !== option);
    onValueChange(next);
  }

  return (
    <Popover.Root onOpenChange={(open) => !open && setSearch("")}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={
            chosen.length ? `${label}: ${chosen.length} selected` : label
          }
          title={notApplicable}
          className={cx(
            buttonClass("secondary", "sm"),
            chosen.length > 0 && "border-brand bg-surface-selected",
            notApplicable && "opacity-60",
          )}
        >
          {label}
          {chosen.length > 0 && (
            <span className="rounded-control bg-brand px-1.5 text-caption font-semibold text-on-brand tabular-nums">
              {chosen.length}
            </span>
          )}
          <ChevronDownIcon aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          aria-label={label}
          className="z-50 flex max-h-[min(24rem,var(--radix-popover-content-available-height))] w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-sheet border border-line bg-surface-raised p-3 shadow-popover"
        >
          {notApplicable && (
            <p className="text-caption text-ink-muted">{notApplicable}</p>
          )}
          {options.length >= SEARCH_FROM && (
            <div className="relative">
              <MagnifyingGlassIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-subtle"
              />
              <input
                type="search"
                aria-label={`Search ${label.toLowerCase()}`}
                placeholder="Search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={cx(inputClass, "h-9 pl-8")}
              />
            </div>
          )}
          <div
            role="group"
            aria-label={`${label} options`}
            className="flex min-h-0 flex-col gap-2 overflow-y-auto py-1"
          >
            {shown.length === 0 && (
              <p className="text-table text-ink-muted">Nothing matches.</p>
            )}
            {shown.map((option) => (
              <Checkbox
                key={option.value}
                label={option.label}
                checked={value.includes(option.value)}
                onCheckedChange={(checked) => toggle(option.value, checked)}
              />
            ))}
          </div>
          {chosen.length > 0 && (
            <button
              type="button"
              onClick={() => onValueChange([])}
              className="self-start rounded-control text-table font-semibold text-ink-link hover:underline"
            >
              Clear {label.toLowerCase()}
            </button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
