"use client";

import { ArrowDownIcon, ArrowUpIcon } from "@radix-ui/react-icons";
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type Updater,
} from "@tanstack/react-table";
import { Fragment, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * Table shell on TanStack Table: 13.5px rows, optional sunken group headers,
 * hover rows, sortable columns, and stacked rows under 768px. Feature tables
 * (task 4+) supply columns and data; filters and paging belong to them.
 */
export function DataTable<T>({
  columns,
  data,
  caption,
  getRowId,
  groupBy,
  empty,
  sorting: controlledSorting,
  onSortingChange,
  pagination,
}: {
  columns: ColumnDef<T, unknown>[];
  data: T[];
  /** Accessible name of the table. */
  caption: string;
  getRowId?: (row: T) => string;
  /** Rows with the same value sit under one sunken header, in data order. */
  groupBy?: (row: T) => string;
  empty?: ReactNode;
  /**
   * Sort order kept by the caller (a feature table keeps it in the URL). Without it the
   * table sorts on its own state.
   */
  sorting?: SortingState;
  onSortingChange?: (sorting: SortingState) => void;
  /** Show one page of the sorted rows (`pageIndex` starts at 0). */
  pagination?: { pageIndex: number; pageSize: number };
}) {
  const [ownSorting, setOwnSorting] = useState<SortingState>([]);
  const sorting = controlledSorting ?? ownSorting;
  const setSorting = (updater: Updater<SortingState>) => {
    const next = typeof updater === "function" ? updater(sorting) : updater;
    if (controlledSorting === undefined) setOwnSorting(next);
    onSortingChange?.(next);
  };
  // TanStack's table object isn't memoizable; React Compiler skips this component, which is fine.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: pagination ? { sorting, pagination } : { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(pagination ? { getPaginationRowModel: getPaginationRowModel() } : {}),
    getRowId: getRowId ? (row) => getRowId(row) : undefined,
  });

  const rows = table.getRowModel().rows;
  if (rows.length === 0 && empty) {
    return <>{empty}</>;
  }
  const span = table.getVisibleLeafColumns().length;
  let lastGroup: string | null = null;

  return (
    <table className="w-full border-collapse text-left text-table text-ink">
      <caption className="sr-only">{caption}</caption>
      <thead className="max-md:sr-only">
        {table.getHeaderGroups().map((group) => (
          <tr key={group.id} className="border-b border-line">
            {group.headers.map((header) => {
              const sorted = header.column.getIsSorted();
              const label = flexRender(
                header.column.columnDef.header,
                header.getContext(),
              );
              return (
                <th
                  key={header.id}
                  scope="col"
                  aria-sort={
                    sorted === "asc"
                      ? "ascending"
                      : sorted === "desc"
                        ? "descending"
                        : header.column.getCanSort()
                          ? "none"
                          : undefined
                  }
                  className="px-4 py-2 text-table font-semibold text-ink-muted first:sm:pl-5"
                >
                  {header.column.getCanSort() ? (
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className="inline-flex items-center gap-1 rounded-control font-semibold hover:text-ink"
                    >
                      {label}
                      {sorted === "asc" && <ArrowUpIcon aria-hidden="true" />}
                      {sorted === "desc" && (
                        <ArrowDownIcon aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    label
                  )}
                </th>
              );
            })}
          </tr>
        ))}
      </thead>
      <tbody>
        {rows.map((row) => {
          const group = groupBy ? groupBy(row.original) : null;
          const header =
            group !== null && group !== lastGroup ? (
              <tr key={`group-${group}-${row.id}`}>
                <th
                  scope="colgroup"
                  colSpan={span}
                  className="bg-surface-sunken px-4 py-1.5 text-table font-semibold text-ink first:sm:pl-5"
                >
                  {group}
                </th>
              </tr>
            ) : null;
          lastGroup = group;
          return (
            <Fragment key={row.id}>
              {header}
              <tr
                className={cx(
                  "border-b border-line transition-colors duration-150 last:border-b-0 hover:bg-surface-hover",
                  "max-md:block max-md:px-4 max-md:py-2",
                )}
              >
                {row.getVisibleCells().map((cell) => {
                  const heading = cell.column.columnDef.header;
                  return (
                    <td
                      key={cell.id}
                      data-label={typeof heading === "string" ? heading : ""}
                      className={cx(
                        "px-4 py-2.5 align-middle first:sm:pl-5",
                        "max-md:flex max-md:items-baseline max-md:gap-2 max-md:px-0 max-md:py-0.5",
                        "max-md:before:w-24 max-md:before:shrink-0 max-md:before:text-caption max-md:before:text-ink-muted max-md:before:content-[attr(data-label)]",
                      )}
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </td>
                  );
                })}
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
