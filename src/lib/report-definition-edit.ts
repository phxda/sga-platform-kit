// Edits the builder makes to a definition (task 7.2): switching record type or between rows
// and totals, and keeping the parts that depend on each other consistent (a sort names an
// output, a bar chart needs groups). Pure, so the builder and its tests share them.

import type { CustomFieldDef } from "@/lib/custom-fields/types";
import {
  fieldsFor,
  findField,
  GROUPABLE_KINDS,
  outputsOf,
  TITLE_FIELD,
  type ReportEntity,
} from "@/lib/report-builder";
import {
  defaultDefinition,
  type ReportDefinition,
} from "@/lib/schemas/report-definition";

/** A new record type: its default report, keeping the period and the shared filters. */
export function switchEntity(
  current: ReportDefinition,
  entity: ReportEntity,
): ReportDefinition {
  const next = defaultDefinition(entity);
  return current.filters ? { ...next, filters: current.filters } : next;
}

/** Rows or totals, keeping the conditions and filters. */
export function switchMode(
  current: ReportDefinition,
  mode: "list" | "summary",
  defs: readonly CustomFieldDef[],
): ReportDefinition {
  if (current.mode === mode) return current;
  const fields = fieldsFor(current.entity, defs);
  const rest: ReportDefinition = { ...current };
  delete rest.columns;
  delete rest.groupBy;
  delete rest.measures;
  delete rest.sort;
  delete rest.display;
  if (mode === "list") {
    const title = TITLE_FIELD[current.entity];
    const columns = [
      ...(findField(fields, "ref") ? ["ref"] : []),
      title,
      ...(current.groupBy ?? [])
        .map((g) => g.field)
        .filter((f) => f !== title && f !== "ref"),
    ];
    return { ...rest, mode, columns, display: { kind: "table" } };
  }
  const groupable = fields.filter((f) => GROUPABLE_KINDS.includes(f.kind));
  const first =
    (current.columns ?? []).find((id) =>
      groupable.some(
        (f) =>
          f.id === id && f.id !== TITLE_FIELD[current.entity] && f.id !== "ref",
      ),
    ) ??
    groupable.find((f) => f.id === "status")?.id ??
    groupable.find((f) => f.kind !== "text")?.id;
  return {
    ...rest,
    mode,
    groupBy: first ? [{ field: first }] : [],
    measures: [{ fn: "count" }],
    sort: [{ by: "m0", dir: "desc" }],
    display: { kind: first ? "bar" : "table" },
  };
}

/**
 * Drops what no longer fits after an edit: sorts by an output the report no longer shows,
 * a bar chart without groups, a chart measure past the end, empty lists.
 */
export function normalize(
  d: ReportDefinition,
  defs: readonly CustomFieldDef[],
): ReportDefinition {
  const fields = fieldsFor(d.entity, defs);
  const outputs = outputsOf(d, fields).map((o) => o.key);
  const next: ReportDefinition = { ...d };
  if (next.sort) {
    next.sort = next.sort.filter((s) => outputs.includes(s.by));
    if (!next.sort.length) delete next.sort;
  }
  if (next.where && !next.where.length) delete next.where;
  if (next.custom && !Object.keys(next.custom).length) delete next.custom;
  if (next.display) {
    const grouped = next.mode === "summary" && (next.groupBy?.length ?? 0) > 0;
    const measure = next.display.measure;
    next.display = {
      kind: next.display.kind === "bar" && grouped ? "bar" : "table",
      ...(next.mode === "summary" &&
      measure !== undefined &&
      measure < (next.measures?.length ?? 0)
        ? { measure }
        : {}),
    };
  }
  return next;
}
