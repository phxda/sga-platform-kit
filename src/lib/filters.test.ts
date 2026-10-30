import { describe, expect, it } from "vitest";
import {
  EMPTY_FILTERS,
  filterCount,
  filtersToJson,
  hasFilters,
  parseFilters,
  toSearchParams,
} from "./filters";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
// The demo seed's ids are valid Postgres uuids but not RFC 4122 variants.
const DEMO = "00000000-0000-0000-0000-000000000001";

describe("parseFilters", () => {
  it("reads the documented URL form", () => {
    const f = parseFilters(
      new URLSearchParams(
        `from=2026-08-24&to=2026-12-18&committee=${A},${B}&member=${A}&status=${B}&outcome=${A}&department=${B}&contact=${A}`,
      ),
    );
    expect(f).toEqual({
      from: "2026-08-24",
      to: "2026-12-18",
      committee: [A, B],
      member: [A],
      status: [B],
      outcome: [A],
      department: [B],
      contact: [A],
    });
  });

  it("returns empty lists and no period for an empty URL", () => {
    expect(parseFilters(new URLSearchParams())).toEqual(EMPTY_FILTERS);
    expect(hasFilters(parseFilters({}))).toBe(false);
  });

  it("accepts a Next.js searchParams object", () => {
    const f = parseFilters({ status: [A, B], from: "2026-01-02" });
    expect(f.status).toEqual([A, B]);
    expect(f.from).toBe("2026-01-02");
  });

  it("accepts the demo seed's ids", () => {
    expect(parseFilters({ member: DEMO }).member).toEqual([DEMO]);
  });

  it("drops malformed values instead of failing", () => {
    const f = parseFilters({
      from: "yesterday",
      to: "2026-13-45",
      member: `nope,${A},${A}`,
      status: "",
    });
    expect(f.from).toBeUndefined();
    expect(f.to).toBeUndefined();
    expect(f.member).toEqual([A]);
    expect(f.status).toEqual([]);
  });
});

describe("toSearchParams", () => {
  it("round-trips through parseFilters", () => {
    const filters = parseFilters({
      from: "2026-08-24",
      committee: `${A},${B}`,
      outcome: A,
    });
    expect(parseFilters(toSearchParams(filters))).toEqual(filters);
  });

  it("replaces the shared params and leaves the view's own alone", () => {
    const params = new URLSearchParams(
      `view=kanban&scope=led&sort=-target&cf.season=fall&status=${A}&from=2020-01-01`,
    );
    toSearchParams({ ...EMPTY_FILTERS, member: [B] }, params);
    expect(params.get("status")).toBeNull();
    expect(params.get("from")).toBeNull();
    expect(params.get("member")).toBe(B);
    expect(params.get("view")).toBe("kanban");
    expect(params.get("scope")).toBe("led");
    expect(params.get("sort")).toBe("-target");
    expect(params.get("cf.season")).toBe("fall");
  });
});

describe("filtersToJson, hasFilters, filterCount", () => {
  it("sends only what is set, in the shape SQL expects", () => {
    expect(
      filtersToJson({ ...EMPTY_FILTERS, from: "2026-08-24", status: [A] }),
    ).toEqual({ from: "2026-08-24", status: [A] });
    expect(filtersToJson(EMPTY_FILTERS)).toEqual({});
  });

  it("counts a range once", () => {
    const f = {
      ...EMPTY_FILTERS,
      from: "2026-08-24",
      to: "2026-12-18",
      status: [A],
    };
    expect(hasFilters(f)).toBe(true);
    expect(filterCount(f)).toBe(2);
  });
});
