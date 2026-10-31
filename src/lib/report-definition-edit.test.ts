import { describe, expect, it } from "vitest";
import { REPORT_ENTITIES } from "@/lib/report-builder";
import {
  normalize,
  switchEntity,
  switchMode,
} from "@/lib/report-definition-edit";
import {
  defaultDefinition,
  reportDefinitionSchema,
} from "@/lib/schemas/report-definition";

const schema = reportDefinitionSchema([]);

describe("builder edits", () => {
  it("switching rows and totals always leaves a definition that validates", () => {
    for (const entity of REPORT_ENTITIES) {
      const start = defaultDefinition(entity);
      const list = switchMode(start, "list", []);
      const summary = switchMode(list, "summary", []);
      expect(schema.safeParse(list).success, `${entity} list`).toBe(true);
      expect(schema.safeParse(summary).success, `${entity} summary`).toBe(true);
      expect(list.mode).toBe("list");
      expect(summary.mode).toBe("summary");
    }
  });

  it("keeps the shared filters, and only them, on a new record type", () => {
    const start = {
      ...defaultDefinition("initiatives"),
      filters: { from: "2026-08-01" },
      custom: { budget: { op: "range" as const, min: 1, max: null } },
    };
    const next = switchEntity(start, "members");
    expect(next.entity).toBe("members");
    expect(next.filters).toEqual({ from: "2026-08-01" });
    expect(next.custom).toBeUndefined();
  });

  it("drops a sort on an output the report no longer shows, and a chart without groups", () => {
    const d = normalize(
      {
        ...defaultDefinition("initiatives"),
        groupBy: [],
        sort: [{ by: "status", dir: "asc" }],
        display: { kind: "bar", measure: 3 },
      },
      [],
    );
    expect(d.sort).toBeUndefined();
    expect(d.display).toEqual({ kind: "table" });
    expect(schema.safeParse(d).success).toBe(true);
  });
});
