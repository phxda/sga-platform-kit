"use client";

import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordRef } from "@/components/ui/record-ref";
import { formatDate } from "@/lib/dates";
import type { DecisionRow } from "@/server/queries/decisions";

const columns: ColumnDef<DecisionRow, unknown>[] = [
  {
    id: "ref",
    header: "ID",
    accessorFn: (r) => r.ref,
    cell: ({ row }) => (
      <RecordRef
        id={row.original.ref}
        href={`/decisions/${row.original.ref}`}
        className="whitespace-nowrap"
      />
    ),
  },
  {
    id: "title",
    header: "Decision",
    accessorFn: (r) => r.title,
    cell: ({ row }) => (
      <Link
        href={`/decisions/${row.original.ref}`}
        className="text-ink-link underline-offset-2 hover:underline"
      >
        {row.original.title}
      </Link>
    ),
  },
  {
    id: "decidedOn",
    header: "Date",
    accessorFn: (r) => r.decidedOn,
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatDate(row.original.decidedOn)}
      </span>
    ),
  },
  {
    id: "decidedBy",
    header: "Decided by",
    accessorFn: (r) => r.decidedBy,
  },
];

export function DecisionTable({
  rows,
  filtered,
}: {
  rows: DecisionRow[];
  filtered: boolean;
}) {
  return (
    <DataTable
      caption="Decisions"
      columns={columns}
      data={rows}
      getRowId={(r) => r.id}
      empty={
        <EmptyState
          title={filtered ? "No decisions match" : "No decisions yet"}
        >
          {filtered
            ? "Try a different search."
            : "Record what SGA decided, when and by whom, and link it to the work it shaped."}
        </EmptyState>
      }
    />
  );
}
