"use client";

import { CalendarIcon, MixerHorizontalIcon } from "@radix-ui/react-icons";
import * as Popover from "@radix-ui/react-popover";
import { useEffect, useRef, useState } from "react";
import { CustomFieldFilterControls } from "@/components/custom-fields/custom-field-filters";
import { buttonClass } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { cx } from "@/lib/cx";
import type { MemberChoice } from "@/lib/custom-fields/engine";
import {
  hasCustomFieldFilters,
  writeCustomFieldFilters,
  type CustomFieldFilters,
} from "@/lib/custom-fields/filters";
import { activeDefs, type CustomFieldDef } from "@/lib/custom-fields/types";
import { formatDate, formatDateShort } from "@/lib/dates";
import {
  FILTER_PARAMS,
  filterCount,
  type FilterList,
  type Filters,
} from "@/lib/filters";
import { MultiFilter, type FilterOption } from "./multi-filter";
import { useUrlState } from "./use-url-state";

export type FilterBarOptions = Record<FilterList, FilterOption[]>;

/** A list-specific dimension next to the shared ones (communications: status, channel). */
export type ExtraFilter = {
  /** The URL param. */
  param: string;
  label: string;
  options: FilterOption[];
  value: string[];
};

const LABELS: Record<FilterList, string> = {
  committee: "Committee",
  member: "Member",
  status: "Status",
  outcome: "Outcome",
  department: "Department",
  contact: "Stakeholder",
};

const ORDER: FilterList[] = [
  "committee",
  "member",
  "status",
  "outcome",
  "department",
  "contact",
];

/**
 * The shared filter bar (ARCHITECTURE.md 7). It reads and writes the URL, so every view on
 * the page, and anyone the link is shared with, sees the same filters. `period` is what the
 * list is using (the filters' own range, or the default period when none is set).
 */
export function FilterBar({
  query,
  filters,
  period,
  options,
  notApplicable = {},
  custom,
  periodHelp = "Initiatives active in this period: started on or before the end and not closed before the start.",
  extra = [],
  collapseOnPhone = false,
  collapsed = false,
  onApply,
}: {
  /** The search string the page rendered with. */
  query: string;
  filters: Filters;
  period: { from: string; to: string };
  options: FilterBarOptions;
  /** Why a filter does nothing for the list on screen, by dimension. */
  notApplicable?: Partial<Record<FilterList, string>>;
  custom?: {
    defs: CustomFieldDef[];
    value: CustomFieldFilters;
    members: MemberChoice[];
  };
  /** What the period means for the list on screen. */
  periodHelp?: string;
  /** Dimensions only this list has; they sit after the shared ones. */
  extra?: ExtraFilter[];
  /** Under 640px, the dimensions sit behind one "Filters" button. */
  collapseOnPhone?: boolean;
  /** At every width, the dimensions sit behind one "Filters" button (the dashboard). */
  collapsed?: boolean;
  /**
   * Keeps the filters in the caller's state instead of the URL (the report builder): each
   * change edits a copy of `query` the caller holds and passes back.
   */
  onApply?: (edit: (params: URLSearchParams) => void) => void;
}) {
  const url = useUrlState(query);
  const apply = onApply ?? url.apply;
  const pending = onApply ? false : url.pending;
  const [shown, setShown] = useState(false);
  const periodIsDefault = !filters.from && !filters.to;
  const active =
    filterCount(filters) +
    (custom ? Object.keys(custom.value).length : 0) +
    extra.filter((f) => f.value.length > 0).length;

  // Custom field filters are typed into; they reach the URL once typing pauses.
  const [customValue, setCustomValue] = useState(custom?.value ?? {});
  const customKey = JSON.stringify(custom?.value ?? {});
  const [syncedKey, setSyncedKey] = useState(customKey);
  if (syncedKey !== customKey) {
    setSyncedKey(customKey);
    setCustomValue(custom?.value ?? {});
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function changeCustom(next: CustomFieldFilters) {
    setCustomValue(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      apply((p) => {
        writeCustomFieldFilters(p, next);
        p.delete("page");
      });
    }, 400);
  }

  const customCount = Object.keys(customValue).length;
  const hasCustom = custom && activeDefs(custom.defs).length > 0;

  return (
    <div
      role="search"
      aria-label="Filters"
      className="flex flex-wrap items-center gap-2"
    >
      <Popover.Root>
        <Popover.Trigger asChild>
          <button
            type="button"
            className={cx(
              buttonClass("secondary", "sm"),
              !periodIsDefault && "border-brand bg-surface-selected",
            )}
          >
            <CalendarIcon aria-hidden="true" />
            <span className="sr-only">Period: </span>
            <span className="tabular-nums">
              {formatDateShort(period.from)} – {formatDate(period.to)}
            </span>
            {periodIsDefault && (
              <span className="font-normal text-ink-muted">default</span>
            )}
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={6}
            aria-label="Period"
            className="z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-sheet border border-line bg-surface-raised p-3 shadow-popover"
          >
            <p className="text-caption text-ink-muted">{periodHelp}</p>
            <div className="grid grid-cols-2 gap-2">
              <DatePicker
                label="From"
                value={filters.from ?? period.from}
                onValueChange={(day) =>
                  apply((p) => {
                    if (day) p.set("from", day);
                    else p.delete("from");
                    p.delete("page");
                  })
                }
              />
              <DatePicker
                label="To"
                value={filters.to ?? period.to}
                onValueChange={(day) =>
                  apply((p) => {
                    if (day) p.set("to", day);
                    else p.delete("to");
                    p.delete("page");
                  })
                }
              />
            </div>
            {!periodIsDefault && (
              <button
                type="button"
                onClick={() =>
                  apply((p) => {
                    p.delete("from");
                    p.delete("to");
                    p.delete("page");
                  })
                }
                className="self-start rounded-control text-table font-semibold text-ink-link hover:underline"
              >
                Use the default period
              </button>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      {(collapseOnPhone || collapsed) && (
        <span className={collapsed ? undefined : "sm:hidden"}>
          <button
            type="button"
            aria-expanded={shown}
            aria-controls="filter-dimensions"
            onClick={() => setShown((v) => !v)}
            className={cx(
              buttonClass("secondary", "sm"),
              active > 0 && "border-brand bg-surface-selected",
            )}
          >
            <MixerHorizontalIcon aria-hidden="true" />
            Filters
            {active > 0 && (
              <span className="rounded-control bg-brand px-1.5 text-caption font-semibold text-on-brand tabular-nums">
                {active}
              </span>
            )}
          </button>
        </span>
      )}

      <div
        id="filter-dimensions"
        className={cx(
          collapsed && !shown
            ? "hidden"
            : collapseOnPhone && !shown
              ? "hidden sm:contents"
              : "contents",
        )}
      >
        {ORDER.map((name) => (
          <MultiFilter
            key={name}
            label={LABELS[name]}
            options={options[name]}
            value={filters[name]}
            notApplicable={notApplicable[name]}
            onValueChange={(next) =>
              apply((p) => {
                if (next.length) p.set(name, next.join(","));
                else p.delete(name);
                p.delete("page");
              })
            }
          />
        ))}

        {extra.map((filter) => (
          <MultiFilter
            key={filter.param}
            label={filter.label}
            options={filter.options}
            value={filter.value}
            onValueChange={(next) =>
              apply((p) => {
                if (next.length) p.set(filter.param, next.join(","));
                else p.delete(filter.param);
                p.delete("page");
              })
            }
          />
        ))}

        {hasCustom && (
          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                type="button"
                aria-label={
                  customCount
                    ? `Custom fields: ${customCount} filtered`
                    : "Custom fields"
                }
                className={cx(
                  buttonClass("secondary", "sm"),
                  customCount > 0 && "border-brand bg-surface-selected",
                )}
              >
                <MixerHorizontalIcon aria-hidden="true" />
                Custom fields
                {customCount > 0 && (
                  <span className="rounded-control bg-brand px-1.5 text-caption font-semibold text-on-brand tabular-nums">
                    {customCount}
                  </span>
                )}
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="start"
                sideOffset={6}
                aria-label="Custom field filters"
                className="z-50 max-h-[min(32rem,var(--radix-popover-content-available-height))] w-[26rem] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-sheet border border-line bg-surface-raised p-4 shadow-popover"
              >
                <CustomFieldFilterControls
                  defs={custom.defs}
                  value={customValue}
                  onChange={changeCustom}
                  members={custom.members}
                  className="sm:grid-cols-1 lg:grid-cols-1"
                />
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}

        {(active > 0 || (custom && hasCustomFieldFilters(customValue))) && (
          <button
            type="button"
            onClick={() =>
              apply((p) => {
                for (const name of FILTER_PARAMS) p.delete(name);
                for (const filter of extra) p.delete(filter.param);
                writeCustomFieldFilters(p, {});
                p.delete("page");
              })
            }
            className={cx(buttonClass("quiet", "sm"))}
          >
            Clear filters
          </button>
        )}
      </div>
      <span role="status" aria-live="polite" className="sr-only">
        {pending ? "Updating the list" : ""}
      </span>
      {pending && (
        <span aria-hidden="true" className="text-caption text-ink-muted">
          Updating
        </span>
      )}
    </div>
  );
}
