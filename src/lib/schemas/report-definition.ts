// A custom report's definition (task 7.2). The browser only ever sends this: names from the
// builder's whitelist (src/lib/report-builder.ts) and plain values. Every object is strict,
// so an unknown key is refused, and the cross-checks below (fields of the record type,
// operations for the field's kind, values among the field's choices, sorts among the
// report's outputs) mirror private.report_compile, which checks them all again in the
// database. Custom fields (`cf.<key>`) are checked against the active definitions passed in.

import { z } from "zod";
import { FILTER_KIND } from "@/lib/custom-fields/engine";
import {
  activeDefs,
  CUSTOM_FIELD_LIMITS,
  type CustomFieldDef,
} from "@/lib/custom-fields/types";
import {
  CONDITION_OPS,
  DATE_BUCKETS,
  ENTITY_CUSTOM_FIELDS,
  fieldsFor,
  findField,
  GROUPABLE_KINDS,
  MEASURE_FNS,
  measureTakes,
  OPS_BY_KIND,
  REPORT_ENTITIES,
  REPORT_LIMITS,
  VALUELESS_OPS,
  type ReportEntity,
} from "@/lib/report-builder";

const name = z.string().min(1).max(60);
const ids = z.array(z.guid()).max(100).optional();

const filtersShape = z.strictObject({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  committee: ids,
  member: ids,
  status: ids,
  outcome: ids,
  department: ids,
  contact: ids,
});

const bound = z.union([z.number(), z.iso.date(), z.null()]);
const customShape = z
  .record(
    z.string().regex(CUSTOM_FIELD_LIMITS.keyPattern),
    z.discriminatedUnion("op", [
      z.strictObject({
        op: z.literal("any"),
        values: z.array(z.string().max(100)).max(100),
      }),
      z.strictObject({ op: z.literal("contains"), text: z.string().max(200) }),
      z.strictObject({ op: z.literal("range"), min: bound, max: bound }),
      z.strictObject({ op: z.literal("is"), value: z.boolean() }),
    ]),
  )
  .refine((v) => Object.keys(v).length <= 20, "Too many custom field filters.");

const conditionValue = z.union([
  z.string().max(200),
  z.number(),
  z.boolean(),
  z.array(z.string().max(100)).max(100),
]);

export const reportDefinitionShape = z.strictObject({
  version: z.literal(1),
  entity: z.enum(REPORT_ENTITIES),
  mode: z.enum(["list", "summary"]),
  columns: z.array(name).max(REPORT_LIMITS.columns).optional(),
  groupBy: z
    .array(
      z.strictObject({ field: name, bucket: z.enum(DATE_BUCKETS).optional() }),
    )
    .max(REPORT_LIMITS.groups)
    .optional(),
  measures: z
    .array(z.strictObject({ fn: z.enum(MEASURE_FNS), field: name.optional() }))
    .max(REPORT_LIMITS.measures)
    .optional(),
  where: z
    .array(
      z.strictObject({
        field: name,
        op: z.enum(CONDITION_OPS),
        value: conditionValue.optional(),
      }),
    )
    .max(REPORT_LIMITS.conditions)
    .optional(),
  filters: filtersShape.optional(),
  custom: customShape.optional(),
  sort: z
    .array(
      z.strictObject({ by: name, dir: z.enum(["asc", "desc"]).optional() }),
    )
    .max(REPORT_LIMITS.sorts)
    .optional(),
  limit: z.int().min(1).max(REPORT_LIMITS.rows).optional(),
  display: z
    .strictObject({
      kind: z.enum(["table", "bar"]),
      measure: z
        .int()
        .min(0)
        .max(REPORT_LIMITS.measures - 1)
        .optional(),
    })
    .optional(),
});

export type ReportDefinition = z.infer<typeof reportDefinitionShape>;
export type ReportCondition = NonNullable<ReportDefinition["where"]>[number];

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DAY = z.iso.date();

/**
 * The definition schema for the given custom field definitions (every record type's; only
 * active ones of the report's record type count). Parse with it before anything runs.
 */
export function reportDefinitionSchema(defs: readonly CustomFieldDef[]) {
  return reportDefinitionShape.superRefine((d, ctx) => {
    const issue = (message: string, path: PropertyKey[] = []) =>
      ctx.addIssue({ code: "custom", message, path });

    if (JSON.stringify(d).length > REPORT_LIMITS.definitionChars)
      issue("This report has too many choices.");

    const fields = fieldsFor(d.entity, defs);
    const outputs: string[] = [];

    for (const [i, c] of (d.where ?? []).entries()) {
      const path = ["where", i];
      const field = findField(fields, c.field);
      if (!field) {
        issue("A condition names a field these records do not have.", path);
        continue;
      }
      if (!OPS_BY_KIND[field.kind].includes(c.op)) {
        issue("That comparison does not fit this field.", path);
        continue;
      }
      if (VALUELESS_OPS.includes(c.op)) {
        if (c.value !== undefined)
          issue("That comparison does not take a value.", path);
        continue;
      }
      const v = c.value;
      switch (field.kind) {
        case "text":
          if (typeof v !== "string" || v.length < 1)
            issue("Type some text to compare with.", path);
          break;
        case "number":
        case "count":
          if (
            typeof v !== "number" ||
            !Number.isFinite(v) ||
            Math.abs(v) > 1e15
          )
            issue("Enter a number.", path);
          break;
        case "date":
          if (typeof v !== "string" || !ISO_DAY.safeParse(v).success)
            issue("Choose a calendar day.", path);
          break;
        case "boolean":
          if (typeof v !== "boolean") issue("Choose yes or no.", path);
          break;
        default: {
          if (!Array.isArray(v) || v.length < 1) {
            issue("Choose at least one value.", path);
            break;
          }
          const allowed = field.choices?.map((ch) => ch.value);
          for (const value of v) {
            const okValue = allowed
              ? allowed.includes(value)
              : GUID.test(value);
            if (!okValue) {
              issue(
                "A condition names a value this field does not have.",
                path,
              );
              break;
            }
          }
        }
      }
    }

    if (d.mode === "list") {
      if (d.groupBy?.length || d.measures?.length)
        issue("Rows have columns; totals have groupings and measures.");
      const columns = d.columns ?? [];
      if (columns.length < 1) issue("Choose at least one column.", ["columns"]);
      for (const [i, id] of columns.entries()) {
        if (!findField(fields, id))
          issue("A column names a field these records do not have.", [
            "columns",
            i,
          ]);
        if (outputs.includes(id))
          issue("Each column appears once.", ["columns", i]);
        outputs.push(id);
      }
    } else {
      if (d.columns?.length)
        issue("Rows have columns; totals have groupings and measures.");
      let multis = 0;
      for (const [i, g] of (d.groupBy ?? []).entries()) {
        const path = ["groupBy", i];
        const field = findField(fields, g.field);
        if (!field || !GROUPABLE_KINDS.includes(field.kind)) {
          issue("These records cannot be grouped by that field.", path);
          continue;
        }
        if (outputs.includes(g.field)) issue("Group by each field once.", path);
        if (g.bucket && field.kind !== "date")
          issue("Only dates group by day, month or year.", path);
        if (field.kind === "multi" && ++multis > 1)
          issue("Only one grouping can list several values per record.", path);
        outputs.push(g.field);
      }
      const measures = d.measures ?? [];
      if (measures.length < 1)
        issue("Choose at least one measure.", ["measures"]);
      for (const [i, m] of measures.entries()) {
        const path = ["measures", i];
        if (m.fn === "count") {
          if (m.field !== undefined)
            issue("A count counts records; it does not take a field.", path);
        } else {
          const field = m.field ? findField(fields, m.field) : undefined;
          if (!field || !measureTakes(m.fn, field.kind))
            issue(
              "Sums and averages take a number; earliest and latest take a number or date.",
              path,
            );
        }
        outputs.push(`m${i}`);
      }
    }

    for (const [i, s] of (d.sort ?? []).entries()) {
      if (!outputs.includes(s.by))
        issue("Sort by a column, grouping or measure the report shows.", [
          "sort",
          i,
        ]);
    }

    if (d.display) {
      if (
        d.display.kind === "bar" &&
        (d.mode !== "summary" || !(d.groupBy?.length ?? 0))
      )
        issue("A bar chart needs totals grouped by a field.", ["display"]);
      if (
        d.display.measure !== undefined &&
        (d.mode !== "summary" || d.display.measure >= (d.measures?.length ?? 0))
      )
        issue("The chart shows one of the report's measures.", ["display"]);
    }

    if (d.filters?.from && d.filters.to && d.filters.from > d.filters.to)
      issue("A period ends on or after its start.", ["filters"]);

    if (d.custom && Object.keys(d.custom).length) {
      const cfEntity = ENTITY_CUSTOM_FIELDS[d.entity];
      const active = cfEntity
        ? activeDefs(defs.filter((def) => def.entity === cfEntity))
        : [];
      for (const [key, filter] of Object.entries(d.custom)) {
        const def = active.find((x) => x.key === key);
        if (!def) {
          issue(
            "A custom field filter names a field these records do not have.",
            ["custom", key],
          );
          continue;
        }
        const kind = FILTER_KIND[def.fieldType];
        const shapeOk =
          filter.op === kind &&
          (filter.op !== "range" ||
            [filter.min, filter.max].every(
              (b) =>
                b === null ||
                (def.fieldType === "number"
                  ? typeof b === "number" && Math.abs(b) <= 1e15
                  : typeof b === "string"),
            ));
        if (!shapeOk)
          issue("A custom field filter is not one this field takes.", [
            "custom",
            key,
          ]);
      }
    }
  });
}

/** A new report's starting point for each record type. */
export function defaultDefinition(entity: ReportEntity): ReportDefinition {
  switch (entity) {
    case "initiatives":
    case "communications":
      return {
        version: 1,
        entity,
        mode: "summary",
        groupBy: [{ field: "status" }],
        measures: [{ fn: "count" }],
        sort: [{ by: "m0", dir: "desc" }],
        display: { kind: "bar" },
      };
    case "tasks":
      return {
        version: 1,
        entity,
        mode: "summary",
        groupBy: [{ field: "status" }],
        measures: [{ fn: "count" }],
        sort: [{ by: "m0", dir: "desc" }],
        display: { kind: "bar" },
      };
    case "members":
      return {
        version: 1,
        entity,
        mode: "list",
        columns: [
          "name",
          "initiatives_led",
          "initiatives_supported",
          "open_tasks",
        ],
        where: [{ field: "status", op: "in", value: ["active"] }],
        sort: [{ by: "initiatives_led", dir: "desc" }],
        display: { kind: "table" },
      };
    case "committees":
      return {
        version: 1,
        entity,
        mode: "list",
        columns: [
          "name",
          "active_initiatives",
          "completed_initiatives",
          "outstanding_tasks",
        ],
        where: [{ field: "is_archived", op: "is", value: false }],
        display: { kind: "table" },
      };
    case "departments":
      return {
        version: 1,
        entity,
        mode: "list",
        columns: ["name", "communications", "initiatives", "contacts"],
        where: [{ field: "is_archived", op: "is", value: false }],
        sort: [{ by: "communications", dir: "desc" }],
        display: { kind: "table" },
      };
  }
}

/** Saving or renaming a report. */
export const savedReportNameSchema = z
  .string()
  .trim()
  .min(1, "Give the report a name.")
  .max(120, "Keep the name under 120 characters.");

export const createSavedReportSchema = z.strictObject({
  name: savedReportNameSchema,
  definition: z.unknown(),
});

export const updateSavedReportSchema = z.strictObject({
  id: z.guid(),
  name: savedReportNameSchema.optional(),
  definition: z.unknown().optional(),
});

export const deleteSavedReportSchema = z.strictObject({ id: z.guid() });

// ---------------------------------------------------------------------------------
// What public.run_report returns.
// ---------------------------------------------------------------------------------

const cell = z.unknown();
export const reportResultSchema = z.object({
  entity: z.enum(REPORT_ENTITIES),
  mode: z.enum(["list", "summary"]),
  total: z.number(),
  limit: z.number(),
  period: z.object({ from: z.string(), to: z.string() }),
  columns: z.array(
    z.object({
      key: z.string(),
      kind: z.string(),
      ids: z.string().nullable().optional(),
      bucket: z.enum(DATE_BUCKETS).nullable().optional(),
      fn: z.enum(MEASURE_FNS).optional(),
      field: z.string().optional(),
      fieldKind: z.string().optional(),
    }),
  ),
  rows: z.array(
    z.object({
      id: z.string().optional(),
      ref: z.string().nullable().optional(),
      v: z.array(cell),
      k: z.array(z.string().nullable()),
      cells: z.record(z.string(), z.array(z.string())).nullable().optional(),
      ids: z.array(z.string()).optional(),
    }),
  ),
});

export type ReportResult = z.infer<typeof reportResultSchema>;
export type ReportColumn = ReportResult["columns"][number];
export type ReportRow = ReportResult["rows"][number];
