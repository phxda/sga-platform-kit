"use client";

import type { ColumnDef, SortingState } from "@tanstack/react-table";
import Link from "next/link";
import { useMemo } from "react";
import {
  customFieldColumnChoices,
  customFieldColumns,
} from "@/components/custom-fields/custom-field-columns";
import { useUrlState } from "@/components/filters/use-url-state";
import { Button } from "@/components/ui/button";
import { ColumnPicker, type ColumnChoice } from "@/components/ui/column-picker";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordRef } from "@/components/ui/record-ref";
import { OutcomeBadge, StatusBadge } from "@/components/ui/status-badge";
import type { MemberNames } from "@/lib/custom-fields/engine";
import type { CustomFieldDef } from "@/lib/custom-fields/types";
import { formatDate } from "@/lib/dates";
import { agoText, daysBetween } from "@/lib/initiative-page";
import {
  columnsParam,
  PAGE_SIZE,
  sortParam,
  STANDARD_COLUMNS,
  type Sort,
} from "@/lib/initiative-views";
import type {
  InitiativeListRow,
  InitiativeStatusOption,
} from "@/server/queries/initiative-list";

const link = "text-ink-link underline-offset-2 hover:underline";
const none = <span className="text-ink-subtle">-</span>;
const text = (value: string | null | undefined) => (value ? value : none);

/**
 * The Table view: sortable columns, a column chooser that includes custom fields, and the
 * sort, columns and page all kept in the URL beside the shared filters.
 */
export function InitiativeTable({
  rows,
  total,
  statuses,
  defs,
  members,
  query,
  columns: visible,
  sort,
  page,
  today,
  filtered,
}: {
  rows: InitiativeListRow[];
  /** Matching initiatives, which can exceed the rows loaded. */
  total: number;
  statuses: InitiativeStatusOption[];
  defs: CustomFieldDef[];
  members: MemberNames;
  query: string;
  columns: string[];
  sort: Sort | null;
  page: number;
  /** Today in SGA's time zone ("2026-10-30"), for "3 days ago". */
  today: string;
  filtered: boolean;
}) {
  const { apply } = useUrlState(query);
  const statusById = useMemo(
    () => new Map(statuses.map((s, i) => [s.id, { ...s, order: i }])),
    [statuses],
  );

  const choices: ColumnChoice[] = [
    ...STANDARD_COLUMNS.map((c) => ({
      id: c.id,
      label: c.label,
      locked: c.locked,
    })),
    ...customFieldColumnChoices(defs),
  ];

  const standard: Record<string, ColumnDef<InitiativeListRow, unknown>> = {
    ref: {
      id: "ref",
      header: "ID",
      accessorFn: (r) => r.ref,
      cell: ({ row }) => (
        <RecordRef
          id={row.original.ref}
          href={`/initiatives/${row.original.ref}`}
          className="whitespace-nowrap"
        />
      ),
    },
    title: {
      id: "title",
      header: "Title",
      accessorFn: (r) => r.title,
      cell: ({ row }) => (
        <Link href={`/initiatives/${row.original.ref}`} className={link}>
          {row.original.title}
        </Link>
      ),
    },
    status: {
      id: "status",
      header: "Status",
      accessorFn: (r) => statusById.get(r.statusId)?.order ?? 0,
      cell: ({ row }) => {
        const status = statusById.get(row.original.statusId);
        return status ? (
          <StatusBadge kind={status.kind} label={status.label} size="sm" />
        ) : (
          none
        );
      },
    },
    lead: {
      id: "lead",
      header: "Lead",
      accessorFn: (r) => r.leads.join(", ") || undefined,
      cell: ({ row }) =>
        row.original.leads.length ? (
          row.original.leads.join(", ")
        ) : (
          <span className="text-ink-muted">Unassigned</span>
        ),
    },
    supporters: {
      id: "supporters",
      header: "Supporters",
      accessorFn: (r) => r.supporters.join(", ") || undefined,
      cell: ({ row }) => text(row.original.supporters.join(", ")),
    },
    category: {
      id: "category",
      header: "Category",
      accessorFn: (r) => r.category,
    },
    originator: {
      id: "originator",
      header: "Started by",
      accessorFn: (r) => r.originator,
    },
    target: {
      id: "target",
      header: "Target date",
      accessorFn: (r) => r.targetDate,
      cell: ({ row }) => (
        <span className="whitespace-nowrap tabular-nums">
          {formatDate(row.original.targetDate)}
        </span>
      ),
    },
    start: {
      id: "start",
      header: "Start date",
      accessorFn: (r) => r.startDate ?? undefined,
      cell: ({ row }) =>
        row.original.startDate ? (
          <span className="whitespace-nowrap tabular-nums">
            {formatDate(row.original.startDate)}
          </span>
        ) : (
          none
        ),
    },
    updated: {
      id: "updated",
      header: "Last update",
      accessorFn: (r) => r.lastUpdateAt,
      cell: ({ row }) => (
        <span className="whitespace-nowrap tabular-nums">
          {agoText(daysBetween(row.original.lastUpdateAt, today))}
        </span>
      ),
    },
    outcome: {
      id: "outcome",
      header: "Outcome",
      accessorFn: (r) => r.outcome ?? undefined,
      cell: ({ row }) =>
        row.original.outcome ? (
          <OutcomeBadge outcome={row.original.outcome} size="sm" />
        ) : (
          none
        ),
    },
    progress: {
      id: "progress",
      header: "Progress summary",
      accessorFn: (r) => r.progressSummary ?? undefined,
      cell: ({ row }) => (
        <span className="line-clamp-2 max-w-[40ch]">
          {text(row.original.progressSummary)}
        </span>
      ),
    },
    created: {
      id: "created",
      header: "Created",
      accessorFn: (r) => r.createdAt,
      cell: ({ row }) => (
        <span className="whitespace-nowrap tabular-nums">
          {formatDate(row.original.createdAt)}
        </span>
      ),
    },
  };

  const cfColumns = customFieldColumns<InitiativeListRow>(
    defs,
    (r) => r.customFields,
    members,
  );
  const all: ColumnDef<InitiativeListRow, unknown>[] = [
    ...STANDARD_COLUMNS.map((c) => standard[c.id]),
    ...cfColumns,
  ].map((column) => ({
    ...column,
    sortUndefined: "last" as const,
    sortDescFirst: false,
  }));
  const shown = all.filter((c) => c.id && visible.includes(c.id));

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const from = rows.length === 0 ? 0 : (current - 1) * PAGE_SIZE + 1;
  const to = Math.min(current * PAGE_SIZE, rows.length);

  const sorting: SortingState = sort ? [{ id: sort.id, desc: sort.desc }] : [];

  function goTo(next: number) {
    apply((p) => {
      if (next <= 1) p.delete("page");
      else p.set("page", String(next));
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2 sm:px-5">
        <p className="text-table text-ink-muted" data-testid="result-count">
          <span className="whitespace-nowrap tabular-nums">{total}</span>{" "}
          {total === 1 ? "initiative" : "initiatives"}
        </p>
        <ColumnPicker
          choices={choices}
          visible={visible}
          onVisibleChange={(next) =>
            apply((p) => {
              const value = columnsParam(next, defs);
              if (value) p.set("cols", value);
              else p.delete("cols");
            })
          }
        />
      </div>
      <div className="relative overflow-x-auto">
        <DataTable
          caption="Initiatives"
          columns={shown}
          data={rows}
          getRowId={(r) => r.id}
          sorting={sorting}
          onSortingChange={(next) =>
            apply((p) => {
              const value = sortParam(
                next[0] ? { id: next[0].id, desc: next[0].desc } : null,
              );
              if (value) p.set("sort", value);
              else p.delete("sort");
              p.delete("page");
            })
          }
          pagination={{ pageIndex: current - 1, pageSize: PAGE_SIZE }}
          empty={
            <EmptyState
              title={filtered ? "No initiatives match" : "No initiatives here"}
            >
              {filtered
                ? "Try a different scope, widen the period, or clear the filters."
                : "Initiatives you lead or take part in will appear here."}
            </EmptyState>
          }
        />
      </div>
      {rows.length > 0 && (
        <nav
          aria-label="Pages"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2 sm:px-5"
        >
          <p className="text-caption text-ink-muted tabular-nums">
            Showing {from}-{to} of {rows.length}
            {total > rows.length && ` loaded (${total} match)`}
          </p>
          {pages > 1 && (
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={current <= 1}
                onClick={() => goTo(current - 1)}
              >
                Previous page
              </Button>
              <Button
                size="sm"
                disabled={current >= pages}
                onClick={() => goTo(current + 1)}
              >
                Next page
              </Button>
            </div>
          )}
        </nav>
      )}
    </div>
  );
}
