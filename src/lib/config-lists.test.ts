// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  CONFIG_LIST_KEYS,
  CONFIG_LISTS,
  configListColumns,
  configListEntrySchema,
  defaultEntry,
  toConfigListRow,
  type ConfigListEntry,
} from "./config-lists";
import type { Database } from "./database.types";

type Tables = Database["public"]["Tables"];

describe("config list registry", () => {
  it("selects only columns each table has", () => {
    for (const key of CONFIG_LIST_KEYS) {
      const columns = configListColumns(CONFIG_LISTS[key]).split(", ");
      // Compile-time check that every key is a table; runtime check of the column set.
      const row: Partial<Record<keyof Tables[typeof key]["Row"], true>> = {};
      for (const column of columns) {
        (row as Record<string, true>)[column] = true;
      }
      expect(columns).toContain("label");
      expect(columns.includes("kind")).toBe(!!CONFIG_LISTS[key].kinds);
      expect(columns.includes("is_default")).toBe(CONFIG_LISTS[key].hasDefault);
    }
  });

  it("maps statuses to the seven fixed kinds", () => {
    expect(CONFIG_LISTS.initiative_statuses.kinds?.map((k) => k.value)).toEqual(
      [
        "proposed",
        "planned",
        "active",
        "attention",
        "paused",
        "done",
        "discontinued",
      ],
    );
  });
});

describe("configListEntrySchema", () => {
  it("needs a label and a kind to create a status", () => {
    const schema = configListEntrySchema(
      CONFIG_LISTS.initiative_statuses,
      "create",
    );
    expect(schema.safeParse({ label: "Drafting" }).success).toBe(false);
    expect(schema.safeParse({ label: "Drafting", kind: "nope" }).success).toBe(
      false,
    );
    expect(schema.parse({ label: " Drafting ", kind: "planned" })).toEqual({
      label: "Drafting",
      kind: "planned",
    });
  });

  it("refuses fields a list doesn't have", () => {
    const outcomes = configListEntrySchema(CONFIG_LISTS.outcomes, "create");
    expect(outcomes.safeParse({ label: "Mixed", kind: "done" }).success).toBe(
      false,
    );
    const channels = configListEntrySchema(
      CONFIG_LISTS.communication_channels,
      "update",
    );
    expect(channels.safeParse({ description: "x" }).success).toBe(false);
    expect(channels.safeParse({ is_default: true }).success).toBe(false);
  });

  it("allows partial updates and clearing a description", () => {
    const schema = configListEntrySchema(CONFIG_LISTS.categories, "update");
    const parsed = schema.parse({ description: "", committeeId: null });
    expect(toConfigListRow(parsed)).toEqual({
      description: null,
      committee_id: null,
    });
  });
});

describe("defaultEntry", () => {
  const entry = (over: Partial<ConfigListEntry>): ConfigListEntry => ({
    id: over.label ?? "x",
    label: "x",
    kind: "proposed",
    description: null,
    committeeId: null,
    sortOrder: 0,
    isDefault: false,
    isArchived: false,
    ...over,
  });

  it("prefers the marked default, else the first open entry", () => {
    const spec = CONFIG_LISTS.initiative_statuses;
    expect(
      defaultEntry(spec, [
        entry({ label: "Done", kind: "done", sortOrder: 0 }),
        entry({ label: "Planned", kind: "planned", sortOrder: 1 }),
      ])?.label,
    ).toBe("Planned");
    expect(
      defaultEntry(spec, [
        entry({ label: "Planned", kind: "planned" }),
        entry({ label: "Proposed", isDefault: true, sortOrder: 2 }),
      ])?.label,
    ).toBe("Proposed");
  });
});
