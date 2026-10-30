// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  customFieldFiltersSchema,
  parseCustomFieldFilters,
  writeCustomFieldFilters,
  type CustomFieldFilters,
} from "./filters";
import { def } from "./test-fixtures";

const defs = [
  def("single_select", { key: "season" }),
  def("multi_select", { key: "campuses" }),
  def("member", { key: "liaison" }),
  def("short_text", { key: "code" }),
  def("number", { key: "budget" }),
  def("date", { key: "vote_on" }),
  def("checkbox", { key: "public" }),
  def("url", { key: "old", isArchived: true }),
];

describe("custom field filters in the URL", () => {
  it("reads each field by its type", () => {
    const params = new URLSearchParams(
      "cf.season=fall,spring&cf.campuses=east&cf.liaison=m1&cf.code=SGA&cf.budget=10..500" +
        "&cf.vote_on=2026-11-01..&cf.public=no&cf.old=x&cf.unknown=1&committee=c1",
    );
    expect(parseCustomFieldFilters(params, defs)).toEqual({
      season: { op: "any", values: ["fall", "spring"] },
      campuses: { op: "any", values: ["east"] },
      liaison: { op: "any", values: ["m1"] },
      code: { op: "contains", text: "SGA" },
      budget: { op: "range", min: 10, max: 500 },
      vote_on: { op: "range", min: "2026-11-01", max: null },
      public: { op: "is", value: false },
    });
  });

  it("drops params that say nothing usable", () => {
    const params = new URLSearchParams(
      "cf.season=&cf.budget=..&cf.vote_on=soon..&cf.public=maybe&cf.code=%20",
    );
    expect(parseCustomFieldFilters(params, defs)).toEqual({});
  });

  it("accepts Next.js searchParams objects", () => {
    expect(
      parseCustomFieldFilters({ "cf.season": ["fall", "spring"] }, defs),
    ).toEqual({ season: { op: "any", values: ["fall", "spring"] } });
  });

  it("round-trips, replacing only cf. params", () => {
    const filters: CustomFieldFilters = {
      season: { op: "any", values: ["fall"] },
      budget: { op: "range", min: null, max: 20 },
      public: { op: "is", value: true },
    };
    const params = writeCustomFieldFilters(
      new URLSearchParams("committee=c1&cf.code=old&view=table"),
      filters,
    );
    expect(params.get("committee")).toBe("c1");
    expect(params.get("view")).toBe("table");
    expect(params.has("cf.code")).toBe(false);
    expect(params.get("cf.budget")).toBe("..20");
    expect(parseCustomFieldFilters(params, defs)).toEqual(filters);
  });

  it("is what the server accepts for match_custom_fields", () => {
    const parsed = parseCustomFieldFilters(
      new URLSearchParams(
        "cf.season=fall&cf.budget=1..&cf.vote_on=..2026-12-01",
      ),
      defs,
    );
    expect(customFieldFiltersSchema.safeParse(parsed).success).toBe(true);
    expect(
      customFieldFiltersSchema.safeParse({
        "bad key": { op: "is", value: true },
      }).success,
    ).toBe(false);
  });
});
