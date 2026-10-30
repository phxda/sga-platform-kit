"use client";

import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { useMemo } from "react";
import { useUrlState } from "@/components/filters/use-url-state";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { COMM_KIND } from "@/lib/communications";
import { PAGE_SIZE } from "@/lib/communication-views";
import { formatDate, formatDateTime } from "@/lib/dates";
import type {
  CommChannelOption,
  CommStatusOption,
  CommunicationListRow,
} from "@/server/queries/communications";

const link = "text-ink-link underline-offset-2 hover:underline";
const none = <span className="text-ink-subtle">-</span>;

/** The communications log: newest first, sortable, paged in the URL beside the filters. */
export function CommunicationTable({
  rows,
  total,
  statuses,
  channels,
  query,
  page,
  filtered,
}: {
  rows: CommunicationListRow[];
  /** Matching communications, which can exceed the rows loaded. */
  total: number;
  statuses: CommStatusOption[];
  channels: CommChannelOption[];
  query: string;
  page: number;
  filtered: boolean;
}) {
  const { apply } = useUrlState(query);
  const statusById = useMemo(
    () => new Map(statuses.map((s, i) => [s.id, { ...s, order: i }])),
    [statuses],
  );
  const channelById = useMemo(
    () => new Map(channels.map((c) => [c.id, c.label])),
    [channels],
  );

  const columns: ColumnDef<CommunicationListRow, unknown>[] = [
    {
      id: "ref",
      header: "ID",
      accessorFn: (r) => r.ref,
      cell: ({ row }) => (
        <RecordRef
          id={row.original.ref}
          href={`/communications/${row.original.ref}`}
          className="whitespace-nowrap"
        />
      ),
    },
    {
      id: "date",
      header: "Date",
      accessorFn: (r) => r.occurredAt,
      cell: ({ row }) => (
        <span
          className="whitespace-nowrap tabular-nums"
          title={formatDateTime(row.original.occurredAt)}
        >
          {formatDate(row.original.occurredAt)}
        </span>
      ),
    },
    {
      id: "subject",
      header: "Subject",
      accessorFn: (r) => r.subject,
      cell: ({ row }) => (
        <Link href={`/communications/${row.original.ref}`} className={link}>
          {row.original.subject}
        </Link>
      ),
    },
    {
      id: "contact",
      header: "Contact",
      accessorFn: (r) => r.contactName,
      cell: ({ row }) =>
        row.original.contactRef ? (
          <Link href={`/contacts/${row.original.contactRef}`} className={link}>
            {row.original.contactName}
          </Link>
        ) : (
          row.original.contactName
        ),
    },
    {
      id: "department",
      header: "Department",
      accessorFn: (r) => r.departmentName ?? undefined,
      cell: ({ row }) =>
        row.original.departmentRef ? (
          <Link
            href={`/departments/${row.original.departmentRef}`}
            className={link}
          >
            {row.original.departmentName}
          </Link>
        ) : (
          none
        ),
    },
    {
      id: "channel",
      header: "Channel",
      accessorFn: (r) => channelById.get(r.channelId) ?? "",
    },
    {
      id: "status",
      header: "Status",
      accessorFn: (r) => statusById.get(r.statusId)?.order ?? 0,
      cell: ({ row }) => {
        const status = statusById.get(row.original.statusId);
        return status ? (
          <StatusBadge
            kind={COMM_KIND[status.kind]}
            label={status.label}
            size="sm"
          />
        ) : (
          none
        );
      },
    },
    {
      id: "responsible",
      header: "Responsible",
      accessorFn: (r) => r.responsible,
    },
    {
      id: "open",
      header: "Open commitments",
      accessorFn: (r) => r.openCommitments,
      cell: ({ row }) =>
        row.original.openCommitments ? (
          <span className="tabular-nums">{row.original.openCommitments}</span>
        ) : (
          none
        ),
    },
  ];

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const from = rows.length === 0 ? 0 : (current - 1) * PAGE_SIZE + 1;
  const to = Math.min(current * PAGE_SIZE, rows.length);

  function goTo(next: number) {
    apply((p) => {
      if (next <= 1) p.delete("page");
      else p.set("page", String(next));
    });
  }

  return (
    <div>
      <div className="border-b border-line px-4 py-2 sm:px-5">
        <p className="text-table text-ink-muted" data-testid="result-count">
          <span className="whitespace-nowrap tabular-nums">{total}</span>{" "}
          {total === 1 ? "communication" : "communications"}
        </p>
      </div>
      <DataTable
        caption="Communications"
        columns={columns}
        data={rows}
        getRowId={(r) => r.id}
        pagination={{ pageIndex: current - 1, pageSize: PAGE_SIZE }}
        empty={
          <EmptyState
            title={filtered ? "No communications match" : "Nothing logged yet"}
          >
            {filtered
              ? "Try widening the period or clearing the filters."
              : "Emails, meetings and calls with people outside SGA appear here once they are logged. Use Log communication to add the first."}
          </EmptyState>
        }
      />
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
