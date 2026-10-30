"use client";

import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { customFieldColumns } from "@/components/custom-fields/custom-field-columns";
import { DataTable } from "@/components/ui/data-table";
import { RecordRef } from "@/components/ui/record-ref";
import type { MemberNames } from "@/lib/custom-fields/engine";
import type { CustomFieldDef } from "@/lib/custom-fields/types";
import { formatDate } from "@/lib/dates";
import { DEPARTMENT_KIND_LABELS } from "@/lib/schemas/directory";
import type { ContactRow, DepartmentRow } from "@/server/queries/directory";

const link = "text-ink-link underline-offset-2 hover:underline";

function lastInteraction(value: string | null) {
  return value ? (
    <span className="tabular-nums">{formatDate(value)}</span>
  ) : (
    <span className="text-ink-subtle">None yet</span>
  );
}

function areas(list: string[]) {
  return list.length ? (
    list.join(", ")
  ) : (
    <span className="text-ink-subtle">-</span>
  );
}

export function ContactsTable({
  rows,
  defs,
  members,
  empty,
}: {
  rows: ContactRow[];
  defs: CustomFieldDef[];
  members: MemberNames;
  empty: React.ReactNode;
}) {
  const columns: ColumnDef<ContactRow, unknown>[] = [
    {
      id: "name",
      header: "Name",
      accessorFn: (r) => r.name,
      cell: ({ row }) => (
        <Link href={`/contacts/${row.original.ref}`} className={link}>
          {row.original.name}
        </Link>
      ),
    },
    {
      id: "ref",
      header: "ID",
      accessorFn: (r) => r.ref,
      cell: ({ row }) => <RecordRef id={row.original.ref} />,
    },
    { id: "title", header: "Title", accessorFn: (r) => r.title ?? "" },
    {
      id: "department",
      header: "Department or organization",
      accessorFn: (r) => r.departmentName ?? "",
      cell: ({ row }) =>
        row.original.departmentRef ? (
          <Link
            href={`/departments/${row.original.departmentRef}`}
            className={link}
          >
            {row.original.departmentName}
          </Link>
        ) : null,
    },
    {
      id: "subjects",
      header: "Subject areas",
      accessorFn: (r) => r.subjectAreas.join(", "),
      cell: ({ row }) => areas(row.original.subjectAreas),
    },
    {
      id: "last",
      header: "Last interaction",
      accessorFn: (r) => r.lastInteractionAt ?? "",
      cell: ({ row }) => lastInteraction(row.original.lastInteractionAt),
    },
    ...customFieldColumns<ContactRow>(defs, (r) => r.customFields, members),
  ];
  return (
    <DataTable
      caption="Contacts"
      columns={columns}
      data={rows}
      getRowId={(r) => r.id}
      empty={empty}
    />
  );
}

export function DepartmentsTable({
  rows,
  defs,
  members,
  empty,
}: {
  rows: DepartmentRow[];
  defs: CustomFieldDef[];
  members: MemberNames;
  empty: React.ReactNode;
}) {
  const columns: ColumnDef<DepartmentRow, unknown>[] = [
    {
      id: "name",
      header: "Name",
      accessorFn: (r) => r.name,
      cell: ({ row }) => (
        <Link href={`/departments/${row.original.ref}`} className={link}>
          {row.original.name}
        </Link>
      ),
    },
    {
      id: "ref",
      header: "ID",
      accessorFn: (r) => r.ref,
      cell: ({ row }) => <RecordRef id={row.original.ref} />,
    },
    {
      id: "kind",
      header: "Type",
      accessorFn: (r) => DEPARTMENT_KIND_LABELS[r.kind],
    },
    {
      id: "contacts",
      header: "Contacts",
      accessorFn: (r) => r.contactCount,
    },
    {
      id: "subjects",
      header: "Subject areas",
      accessorFn: (r) => r.subjectAreas.join(", "),
      cell: ({ row }) => areas(row.original.subjectAreas),
    },
    {
      id: "last",
      header: "Last interaction",
      accessorFn: (r) => r.lastInteractionAt ?? "",
      cell: ({ row }) => lastInteraction(row.original.lastInteractionAt),
    },
    ...customFieldColumns<DepartmentRow>(defs, (r) => r.customFields, members),
  ];
  return (
    <DataTable
      caption="Departments and organizations"
      columns={columns}
      data={rows}
      getRowId={(r) => r.id}
      empty={empty}
    />
  );
}
