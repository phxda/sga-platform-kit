"use client";

import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { useUrlState } from "@/components/filters/use-url-state";
import { Button } from "@/components/ui/button";
import { ColumnPicker } from "@/components/ui/column-picker";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/dates";
import {
  FINANCE_COLUMNS,
  FINANCE_KIND,
  financeColumnsParam,
  type FinanceColumnId,
} from "@/lib/finance";
import { formatCents } from "@/lib/money";
import type { FinanceRequestRow } from "@/server/queries/finance";

const link = "text-ink-link underline-offset-2 hover:underline";
const none = <span className="text-ink-subtle">-</span>;
const money = "whitespace-nowrap tabular-nums";

/** The finance list: one server page of requests, columns and page kept in the URL. */
export function FinanceTable({
  rows,
  total,
  page,
  pageSize,
  query,
  columns: visible,
  filtered,
}: {
  rows: FinanceRequestRow[];
  total: number;
  page: number;
  pageSize: number;
  query: string;
  columns: FinanceColumnId[];
  filtered: boolean;
}) {
  const { apply } = useUrlState(query);

  const all: Record<FinanceColumnId, ColumnDef<FinanceRequestRow, unknown>> = {
    ref: {
      id: "ref",
      header: "ID",
      accessorFn: (r) => r.ref,
      cell: ({ row }) => (
        <RecordRef
          id={row.original.ref}
          href={`/finance/${row.original.ref}`}
          className="whitespace-nowrap"
        />
      ),
    },
    title: {
      id: "title",
      header: "Request",
      accessorFn: (r) => r.title,
      cell: ({ row }) => (
        <Link href={`/finance/${row.original.ref}`} className={link}>
          {row.original.title}
        </Link>
      ),
    },
    rso: {
      id: "rso",
      header: "RSO",
      accessorFn: (r) => r.rsoName ?? undefined,
      cell: ({ row }) => row.original.rsoName ?? none,
    },
    requested: {
      id: "requested",
      header: "Requested",
      accessorFn: (r) => r.requestedAmountCents,
      cell: ({ row }) => (
        <span className={money}>
          {formatCents(row.original.requestedAmountCents)}
        </span>
      ),
    },
    approved: {
      id: "approved",
      header: "Approved",
      accessorFn: (r) => r.approvedAmountCents ?? undefined,
      cell: ({ row }) =>
        row.original.approvedAmountCents === null ? (
          none
        ) : (
          <span className={money}>
            {formatCents(row.original.approvedAmountCents)}
          </span>
        ),
    },
    status: {
      id: "status",
      header: "Status",
      accessorFn: (r) => r.statusLabel,
      cell: ({ row }) => (
        <StatusBadge
          kind={FINANCE_KIND[row.original.statusKind]}
          label={row.original.statusLabel}
          size="sm"
        />
      ),
    },
    due: {
      id: "due",
      header: "Due",
      accessorFn: (r) => r.dueDate ?? undefined,
      cell: ({ row }) =>
        row.original.dueDate ? (
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={money}>{formatDate(row.original.dueDate)}</span>
            {row.original.isOverdue && (
              <StatusBadge kind="attention" label="Overdue" size="sm" bare />
            )}
          </span>
        ) : (
          none
        ),
    },
    contact: {
      id: "contact",
      header: "SGA contact",
      accessorFn: (r) => r.sgaContactName ?? undefined,
      cell: ({ row }) => row.original.sgaContactName ?? none,
    },
    po: {
      id: "po",
      header: "PO or invoice",
      accessorFn: (r) => r.poInvoiceNumber ?? undefined,
      cell: ({ row }) => row.original.poInvoiceNumber ?? none,
    },
    created: {
      id: "created",
      header: "Created",
      accessorFn: (r) => r.createdAt,
      cell: ({ row }) => (
        <span className={money}>{formatDate(row.original.createdAt)}</span>
      ),
    },
  };
  const shown = FINANCE_COLUMNS.filter((c) => visible.includes(c.id)).map(
    (c) => all[c.id],
  );

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = rows.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = (page - 1) * pageSize + rows.length;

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
          {total === 1 ? "request" : "requests"}
        </p>
        <ColumnPicker
          choices={FINANCE_COLUMNS.map((c) => ({
            id: c.id,
            label: c.label,
            locked: c.locked,
          }))}
          visible={visible}
          onVisibleChange={(next) =>
            apply((p) => {
              const value = financeColumnsParam(next);
              if (value) p.set("cols", value);
              else p.delete("cols");
            })
          }
        />
      </div>
      <DataTable
        caption="Finance requests"
        columns={shown}
        data={rows}
        getRowId={(r) => r.id}
        empty={
          <EmptyState
            title={filtered ? "No requests match" : "No finance requests yet"}
          >
            {filtered
              ? "Try clearing the filters or searching for something else."
              : "Requests for SGA money appear here. Use New request to add the first."}
          </EmptyState>
        }
      />
      {rows.length > 0 && (
        <nav
          aria-label="Pages"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2 sm:px-5"
        >
          <p className="text-caption text-ink-muted tabular-nums">
            Showing {from}-{to} of {total}
          </p>
          {pages > 1 && (
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={page <= 1}
                onClick={() => goTo(page - 1)}
              >
                Previous page
              </Button>
              <Button
                size="sm"
                disabled={page >= pages}
                onClick={() => goTo(page + 1)}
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
