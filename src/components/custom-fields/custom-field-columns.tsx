"use client";

import type { ColumnDef } from "@tanstack/react-table";
import type { ColumnChoice } from "@/components/ui/column-picker";
import {
  customFieldSortValue,
  describeCustomField,
  NO_MEMBERS,
  type MemberNames,
} from "@/lib/custom-fields/engine";
import {
  activeDefs,
  type CustomFieldDef,
  type CustomFieldValues,
} from "@/lib/custom-fields/types";
import { CustomFieldValue } from "./custom-field-value";

export const CUSTOM_FIELDS_GROUP = "Custom fields";

/** Column picker entries for an entity's active custom fields ("cf.<key>"). */
export function customFieldColumnChoices(
  defs: CustomFieldDef[],
): ColumnChoice[] {
  return activeDefs(defs).map((def) => ({
    id: describeCustomField(def).id,
    label: def.label,
    group: CUSTOM_FIELDS_GROUP,
  }));
}

/**
 * DataTable columns for an entity's active custom fields, sortable by value (numbers and
 * dates in order, options in the admin's order, empty last).
 */
export function customFieldColumns<T>(
  defs: CustomFieldDef[],
  valuesOf: (row: T) => CustomFieldValues,
  members: MemberNames = NO_MEMBERS,
): ColumnDef<T, unknown>[] {
  return activeDefs(defs).map((def) => ({
    id: describeCustomField(def).id,
    header: def.label,
    // Empty values are undefined, which TanStack keeps last in either direction.
    accessorFn: (row: T) =>
      customFieldSortValue(def, valuesOf(row)[def.key], members) ?? undefined,
    sortUndefined: "last",
    sortDescFirst: false,
    sortingFn: (a, b, id) => {
      const x = a.getValue<string | number>(id);
      const y = b.getValue<string | number>(id);
      return x === y ? 0 : x < y ? -1 : 1;
    },
    cell: ({ row }) => (
      <CustomFieldValue
        def={def}
        value={valuesOf(row.original)[def.key]}
        members={members}
        compact
      />
    ),
  }));
}
