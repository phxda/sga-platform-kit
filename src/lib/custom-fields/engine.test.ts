// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { def } from "./test-fixtures";
import {
  customFieldSortValue,
  describeCustomField,
  FILTER_KIND,
  formatCustomFieldValue,
  keyForLabel,
  memberNames,
  optionValueForLabel,
} from "./engine";
import { CUSTOM_FIELD_LIMITS, CUSTOM_FIELD_TYPES } from "./types";

const members = memberNames([
  { id: "m1", name: "Maya Chen", active: true },
  { id: "m2", name: "Owen Park", active: false },
]);

describe("formatCustomFieldValue", () => {
  it.each([
    ["short_text", "SGA-27", "SGA-27"],
    ["number", 12500, "12,500"],
    ["date", "2026-11-12", "Nov 12, 2026"],
    ["single_select", "fall", "Fall"],
    ["single_select", "winter", "winter"],
    ["multi_select", ["fall", "spring"], "Fall, Spring"],
    ["member", "m2", "Owen Park"],
    ["member", "gone", "Unknown member"],
    ["checkbox", true, "Yes"],
    ["checkbox", undefined, "No"],
  ] as const)("%s %j reads %j", (type, value, text) => {
    expect(formatCustomFieldValue(def(type), value, members)).toBe(text);
  });

  it('is null when unset, so callers can say "Not set"', () => {
    expect(formatCustomFieldValue(def("short_text"), undefined)).toBeNull();
    expect(formatCustomFieldValue(def("multi_select"), [])).toBeNull();
  });
});

describe("customFieldSortValue", () => {
  it("sorts numbers numerically and options in the admin's order", () => {
    const values = [100, 9, 25].map((v) =>
      customFieldSortValue(def("number"), v),
    );
    expect(values).toEqual([100, 9, 25]);
    expect(customFieldSortValue(def("single_select"), "spring")).toBe(1);
    expect(customFieldSortValue(def("date"), undefined)).toBeNull();
  });
});

describe("describeCustomField", () => {
  it("gives every consumer the same id, filter and value kind", () => {
    const d = describeCustomField(def("multi_select", { key: "campuses" }));
    expect(d).toMatchObject({
      id: "cf.campuses",
      filterKind: "any",
      valueKind: "options",
    });
  });

  it("has a filter for every field type", () => {
    for (const type of CUSTOM_FIELD_TYPES)
      expect(FILTER_KIND[type]).toBeTruthy();
  });
});

describe("keys and option values", () => {
  it("derives keys that the database accepts and that aren't taken", () => {
    expect(keyForLabel("Budget code (FY27)", [])).toBe("budget_code_fy27");
    expect(keyForLabel("Budget code", ["budget_code"])).toBe("budget_code_2");
    expect(keyForLabel("2027 goals", [])).toBe("f_2027_goals");
    expect(keyForLabel("!!!", [])).toBe("field");
    for (const label of ["Ünïcode café", "x".repeat(90), "  spaced  "]) {
      expect(keyForLabel(label, [])).toMatch(CUSTOM_FIELD_LIMITS.keyPattern);
    }
  });

  it("derives option values", () => {
    expect(optionValueForLabel("East Baltimore", [])).toBe("east_baltimore");
    expect(optionValueForLabel("Fall", ["fall"])).toBe("fall_2");
    expect(optionValueForLabel("2027", [])).toMatch(
      CUSTOM_FIELD_LIMITS.optionValuePattern,
    );
  });
});

describe("limits match the database", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const dir = join(root, "supabase/migrations");
  const sql = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .map((f) => readFileSync(join(dir, f), "utf8"))
    .join("\n");

  it("uses the same patterns and bounds as private.custom_field_value_error", () => {
    expect(sql).toContain(`'${CUSTOM_FIELD_LIMITS.keyPattern.source}'`);
    expect(sql).toContain(`'${CUSTOM_FIELD_LIMITS.optionValuePattern.source}'`);
    expect(sql).toContain(
      `length(v_text) > ${CUSTOM_FIELD_LIMITS.shortTextMax}`,
    );
    expect(sql).toContain(
      `length(v_text) > ${CUSTOM_FIELD_LIMITS.longTextMax}`,
    );
    expect(sql).toContain(`length(v_text) > ${CUSTOM_FIELD_LIMITS.urlMax}`);
    expect(sql).toContain(">= 1e15");
    expect(sql).toContain(`between 1 and ${CUSTOM_FIELD_LIMITS.optionsMax}`);
  });
});
