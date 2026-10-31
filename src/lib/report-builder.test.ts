import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { def } from "@/lib/custom-fields/test-fixtures";
import {
  fieldsFor,
  formatValue,
  GROUPABLE_KINDS,
  measureLabel,
  measureTakes,
  OPS_BY_KIND,
  REPORT_ENTITIES,
  REPORT_FIELDS,
  VALUELESS_OPS,
  type ReportEntity,
  type ReportField,
} from "@/lib/report-builder";
import {
  defaultDefinition,
  reportDefinitionSchema,
  type ReportDefinition,
} from "@/lib/schemas/report-definition";

const MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261031000030_report_builder.sql"),
  "utf8",
);

const DEFS = [
  def("number", { key: "budget", label: "Budget" }),
  def("single_select", { key: "season", label: "Season" }),
  def("multi_select", { key: "tags", label: "Tags" }),
  def("short_text", { key: "code", label: "Code" }),
  def("date", { key: "vote_on", label: "Vote on" }),
  def("member", { key: "sponsor", label: "Sponsor" }),
  def("checkbox", { key: "funded", label: "Funded" }),
  def("number", { key: "old", label: "Old", isArchived: true }),
  def("single_select", {
    key: "tier",
    label: "Tier",
    entity: "department",
  }),
];
const schema = reportDefinitionSchema(DEFS);
const GUID = "0b9f8a52-4b1e-4a1c-9d7c-1f2e3d4c5b6a";

describe("the builder's catalog", () => {
  it("lists exactly the fields the database compiler knows, with the same kinds", () => {
    const sql = new Map<string, string>();
    for (const m of MIGRATION.matchAll(
      /\('(initiatives|communications|tasks|members|committees|departments)', '([a-z_]+)', '([a-z]+)'/g,
    ))
      sql.set(`${m[1]}.${m[2]}`, m[3]!);
    const ts = new Map<string, string>();
    for (const entity of REPORT_ENTITIES)
      for (const f of REPORT_FIELDS[entity])
        ts.set(`${entity}.${f.id}`, f.kind);
    expect(ts).toEqual(sql);
  });

  it("offers the same enum values as the database", () => {
    for (const entity of REPORT_ENTITIES) {
      for (const f of REPORT_FIELDS[entity].filter((x) => x.kind === "enum")) {
        const start = MIGRATION.indexOf(`('${entity}', '${f.id}', 'enum'`);
        const end = MIGRATION.indexOf("\n    ('", start + 1);
        const tuple = MIGRATION.slice(start, end === -1 ? undefined : end);
        const values = [
          ...(tuple.match(/array\[([^\]]+)\]/)?.[1] ?? "").matchAll(
            /'([a-z_]+)'/g,
          ),
        ].map((m) => m[1]);
        expect(
          f.choices?.map((c) => c.value),
          `${entity}.${f.id}`,
        ).toEqual(values);
      }
    }
  });

  it("adds a record type's active custom fields, and only those", () => {
    const ids = fieldsFor("initiatives", DEFS).map((f) => f.id);
    expect(ids).toContain("cf.budget");
    expect(ids).toContain("cf.tags");
    expect(ids).not.toContain("cf.old");
    expect(ids).not.toContain("cf.tier");
    expect(fieldsFor("departments", DEFS).map((f) => f.id)).toContain(
      "cf.tier",
    );
    expect(fieldsFor("tasks", DEFS).some((f) => f.id.startsWith("cf."))).toBe(
      false,
    );
    const tags = fieldsFor("initiatives", DEFS).find((f) => f.id === "cf.tags");
    expect(tags?.kind).toBe("multi");
    expect(tags?.choices?.map((c) => c.value)).toEqual(["fall", "spring"]);
  });

  it("reads values the American way", () => {
    expect(formatValue("2026-10-30", "date")).toBe("Oct 30, 2026");
    expect(formatValue("2026-10-01", "date", { bucket: "month" })).toBe(
      "October 2026",
    );
    expect(formatValue(null, "text")).toBe("None");
    expect(formatValue(true, "boolean")).toBe("Yes");
    expect(formatValue(12.5, "measure")).toBe("12.5");
    expect(
      measureLabel(
        { fn: "avg", field: "days_to_close" },
        "initiatives",
        REPORT_FIELDS.initiatives,
      ),
    ).toBe("Average days to close");
  });

  it("starts every record type from a definition that validates", () => {
    for (const entity of REPORT_ENTITIES) {
      expect(schema.safeParse(defaultDefinition(entity)).success, entity).toBe(
        true,
      );
    }
  });
});

// ---------------------------------------------------------------------------------
// A seeded fuzz: definitions built from the catalog validate; every mutation that breaks
// the whitelist is refused. The database runs the same idea against real rows
// (supabase/tests/52-report-builder.test.sql).
// ---------------------------------------------------------------------------------

function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rand = ReturnType<typeof prng>;
const pick = <T>(r: Rand, list: readonly T[]): T =>
  list[Math.floor(r() * list.length)]!;

function validCondition(r: Rand, f: ReportField) {
  const op = pick(r, OPS_BY_KIND[f.kind]);
  if (VALUELESS_OPS.includes(op)) return { field: f.id, op };
  switch (f.kind) {
    case "text":
      return { field: f.id, op, value: pick(r, ["a", "Food", "INI-1"]) };
    case "number":
    case "count":
      return { field: f.id, op, value: Math.floor(r() * 20) };
    case "date":
      return { field: f.id, op, value: "2026-09-15" };
    case "boolean":
      return { field: f.id, op, value: r() < 0.5 };
    default:
      return {
        field: f.id,
        op,
        value: f.choices ? [f.choices[0]!.value] : [GUID],
      };
  }
}

function validDefinition(r: Rand): ReportDefinition {
  const entity = pick(r, REPORT_ENTITIES) as ReportEntity;
  const fields = fieldsFor(entity, DEFS);
  const where = Array.from({ length: Math.floor(r() * 3) }, () =>
    validCondition(r, pick(r, fields)),
  );
  const filters =
    r() < 0.5 ? { from: "2026-08-01", to: "2026-12-31" } : undefined;
  if (r() < 0.5) {
    const columns = [
      ...new Set(
        Array.from(
          { length: 1 + Math.floor(r() * 5) },
          () => pick(r, fields).id,
        ),
      ),
    ];
    return {
      version: 1,
      entity,
      mode: "list",
      columns,
      where,
      ...(filters ? { filters } : {}),
      sort: [{ by: pick(r, columns), dir: pick(r, ["asc", "desc"] as const) }],
      limit: 1 + Math.floor(r() * 500),
    } as ReportDefinition;
  }
  const groupable = fields.filter(
    (f) => GROUPABLE_KINDS.includes(f.kind) && f.kind !== "multi",
  );
  const g = pick(r, groupable);
  const numeric = fields.filter((f) => measureTakes("sum", f.kind));
  const measures = [
    { fn: "count" as const },
    ...(numeric.length && r() < 0.6
      ? [
          {
            fn: pick(r, ["sum", "avg", "min", "max"] as const),
            field: pick(r, numeric).id,
          },
        ]
      : []),
  ];
  return {
    version: 1,
    entity,
    mode: "summary",
    groupBy: [
      {
        field: g.id,
        ...(g.kind === "date"
          ? { bucket: pick(r, ["day", "month", "year"] as const) }
          : {}),
      },
    ],
    measures,
    where,
    ...(filters ? { filters } : {}),
    sort: [{ by: pick(r, ["m0", g.id]), dir: "desc" }],
    display: { kind: pick(r, ["table", "bar"] as const) },
  } as ReportDefinition;
}

const HOSTILE: ((d: Record<string, unknown>, r: Rand) => unknown)[] = [
  (d) => ({ ...d, sql: "select * from notebook_entries" }),
  (d) => ({ ...d, entity: "notebook_entries" }),
  (d) => ({ ...d, entity: "auth.users" }),
  (d) => ({ ...d, version: 2 }),
  (d) => ({ ...d, mode: "raw" }),
  (d) => ({ ...d, limit: 100000 }),
  (d) => ({ ...d, limit: 0 }),
  (d) => ({ ...d, limit: 1.5 }),
  (d) => ({ ...d, mode: "list", columns: ["title; drop table members"] }),
  (d) => ({ ...d, mode: "list", columns: ["(select email from auth.users)"] }),
  (d) => ({
    ...d,
    mode: "list",
    groupBy: undefined,
    measures: undefined,
    columns: ["cf.x'); --"],
  }),
  (d) => ({
    ...d,
    mode: "list",
    groupBy: undefined,
    measures: undefined,
    columns: ["cf.old"],
  }),
  (d) => ({ ...d, where: [{ field: "body", op: "contains", value: "x" }] }),
  (d) => ({ ...d, where: [{ field: "title", op: "like", value: "%" }] }),
  (d) => ({
    ...d,
    where: [{ field: "title", op: "contains", value: "x", raw: "1=1" }],
  }),
  (d) => ({ ...d, sort: [{ by: "(select 1)" }] }),
  (d) => ({ ...d, sort: [{ by: "m0", dir: "sideways" }] }),
  (d) => ({ ...d, filters: { from: "yesterday" } }),
  (d) => ({ ...d, filters: { member: ["' or 1=1 --"] } }),
  (d) => ({ ...d, filters: { notebook: [GUID] } }),
  (d) => ({ ...d, custom: { "x'y": { op: "is", value: true } } }),
  (d) => ({ ...d, custom: { old: { op: "range", min: 1, max: 2 } } }),
  (d) => ({ ...d, display: { kind: "pie" } }),
  (d) => ({ ...d, columns: Array.from({ length: 21 }, (_, i) => `c${i}`) }),
  (d) => ({
    ...d,
    where: Array.from({ length: 11 }, () => ({ field: "ref", op: "is_set" })),
  }),
  (d) => ({
    ...d,
    groupBy: [{ field: "title", bucket: "month" }],
    mode: "summary",
    columns: undefined,
    measures: [{ fn: "count" }],
  }),
  (d) => ({
    ...d,
    mode: "summary",
    columns: undefined,
    groupBy: [],
    measures: [{ fn: "sum", field: "title" }],
  }),
  (d) => ({
    ...d,
    mode: "summary",
    columns: undefined,
    groupBy: [],
    measures: [{ fn: "count", field: "id" }],
  }),
  (d) => JSON.stringify(d),
  () => null,
];

describe("definition validation (seeded fuzz)", () => {
  it("accepts every definition built from the whitelist and refuses every mutation", () => {
    const r = prng(72);
    let accepted = 0;
    let refused = 0;
    for (let i = 0; i < 300; i++) {
      const d = validDefinition(r);
      const result = schema.safeParse(d);
      if (!result.success)
        throw new Error(
          `refused a valid definition: ${JSON.stringify(d)}: ${result.error.issues[0]?.message}`,
        );
      accepted++;
      const hostile = pick(r, HOSTILE)(d as Record<string, unknown>, r);
      const bad = schema.safeParse(hostile);
      if (bad.success) throw new Error(`accepted ${JSON.stringify(hostile)}`);
      refused++;
    }
    expect(accepted).toBe(300);
    expect(refused).toBe(300);
  });

  it("refuses every kind of mutation at least once", () => {
    const r = prng(7);
    for (const mutate of HOSTILE) {
      const d = validDefinition(r) as Record<string, unknown>;
      expect(schema.safeParse(mutate(d, r)).success).toBe(false);
    }
  });
});
