import { describe, expect, it } from "vitest";
import { def } from "@/lib/custom-fields/test-fixtures";
import {
  customFieldDefCreateSchema,
  customFieldDefUpdateSchema,
  customFieldsSchema,
  parseCustomFieldValue,
  toFormValues,
} from "./custom-fields";

const MEMBER = "4f1c2a8e-5b9d-4c3e-8f7a-1b2c3d4e5f60";

describe("parseCustomFieldValue", () => {
  it.each([
    ["short_text", "  SGA-27 ", "SGA-27"],
    ["long_text", "Line one\nLine two", "Line one\nLine two"],
    ["url", "https://example.edu/a", "https://example.edu/a"],
    ["number", "1,250.5", 1250.5],
    ["number", 42, 42],
    ["date", "2026-11-12", "2026-11-12"],
    ["single_select", "fall", "fall"],
    ["multi_select", ["spring", "fall"], ["fall", "spring"]],
    ["member", MEMBER, MEMBER],
    // Demo seed ids are hex but not RFC 4122 variants; Postgres takes them.
    [
      "member",
      "122d9e0e-2925-5bf0-dafd-02e97416a3bb",
      "122d9e0e-2925-5bf0-dafd-02e97416a3bb",
    ],
    ["checkbox", true, true],
    ["checkbox", false, false],
  ] as const)("%s accepts %j", (type, input, stored) => {
    expect(parseCustomFieldValue(def(type), input)).toEqual({
      ok: true,
      value: stored,
    });
  });

  it.each([
    ["short_text", "x".repeat(501)],
    ["url", "javascript:alert(1)"],
    ["url", "example.edu"],
    ["number", "twelve"],
    ["number", "1e15"],
    ["date", "2026-02-30"],
    ["date", "11/12/2026"],
    ["single_select", "winter"],
    ["multi_select", ["fall", "fall"]],
    ["multi_select", ["mars"]],
    ["member", "not-a-uuid"],
    ["checkbox", "yes"],
  ] as const)("%s refuses %j", (type, input) => {
    expect(parseCustomFieldValue(def(type), input).ok).toBe(false);
  });

  it("turns empty input into null, which clears the value", () => {
    for (const type of ["short_text", "number", "date", "member"] as const) {
      expect(parseCustomFieldValue(def(type), "  ")).toEqual({
        ok: true,
        value: null,
      });
    }
    expect(parseCustomFieldValue(def("multi_select"), [])).toEqual({
      ok: true,
      value: null,
    });
  });

  it("enforces required, with a sentence that names the field", () => {
    expect(
      parseCustomFieldValue(def("number", { required: true }), ""),
    ).toEqual({ ok: false, message: "Budget is required." });
    expect(
      parseCustomFieldValue(def("checkbox", { required: true }), false).ok,
    ).toBe(false);
  });
});

describe("customFieldsSchema", () => {
  const defs = [
    def("number", { key: "budget", required: true }),
    def("single_select", { key: "season" }),
    def("short_text", { key: "old", isArchived: true }),
  ];

  it("outputs every active field: the value, or null to clear", () => {
    expect(
      customFieldsSchema(defs).parse({ budget: "10", old: "x", stray: 1 }),
    ).toEqual({ budget: 10, season: null });
  });

  it("reports problems at the field's key", () => {
    const result = customFieldsSchema(defs).safeParse({ season: "winter" });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(["budget", "season"]);
  });

  it("keeps an unchanged value whose option has since been removed", () => {
    const schema = customFieldsSchema(defs, {
      initial: { budget: 5, season: "winter" },
    });
    expect(schema.parse({ budget: "5", season: "winter" })).toEqual({
      budget: 5,
      season: "winter",
    });
    expect(
      customFieldsSchema(defs).safeParse({ budget: 5, season: "winter" })
        .success,
    ).toBe(false);
  });

  it("round-trips stored values through the form", () => {
    const stored = { budget: 12.5, season: "fall" };
    const form = toFormValues(defs, stored);
    expect(form).toEqual({ budget: "12.5", season: "fall" });
    expect(customFieldsSchema(defs).parse(form)).toEqual(stored);
  });
});

describe("definition schemas", () => {
  it("needs options for select types and none for others", () => {
    const base = { entity: "initiative", label: "Season" } as const;
    expect(
      customFieldDefCreateSchema.safeParse({
        ...base,
        fieldType: "single_select",
      }).success,
    ).toBe(false);
    expect(
      customFieldDefCreateSchema.safeParse({
        ...base,
        fieldType: "number",
        options: [{ label: "A" }],
      }).success,
    ).toBe(false);
    expect(
      customFieldDefCreateSchema.parse({
        ...base,
        fieldType: "multi_select",
        options: [{ label: "Fall" }, { label: "Spring" }],
      }),
    ).toMatchObject({ required: false, helpText: null });
  });

  it("refuses duplicate option names and malformed keys", () => {
    expect(
      customFieldDefCreateSchema.safeParse({
        entity: "initiative",
        label: "Season",
        fieldType: "single_select",
        options: [{ label: "Fall" }, { label: "fall" }],
      }).success,
    ).toBe(false);
    expect(
      customFieldDefCreateSchema.safeParse({
        entity: "initiative",
        label: "Season",
        key: "1season",
        fieldType: "short_text",
      }).success,
    ).toBe(false);
  });

  it("can't change entity, key or type on update", () => {
    const parsed = customFieldDefUpdateSchema.parse({
      id: MEMBER,
      label: "New name",
      fieldType: "number",
      key: "other",
    });
    expect(parsed).toEqual({ id: MEMBER, label: "New name" });
  });

  it("leaves help text alone unless it is given", () => {
    expect(customFieldDefUpdateSchema.parse({ id: MEMBER }).helpText).toBe(
      undefined,
    );
    expect(
      customFieldDefUpdateSchema.parse({ id: MEMBER, helpText: "" }).helpText,
    ).toBe(null);
  });
});
