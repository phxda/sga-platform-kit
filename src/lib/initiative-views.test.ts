import { describe, expect, it } from "vitest";
import type { CustomFieldDef } from "@/lib/custom-fields/types";
import { NO_ACCESS, type Access } from "@/lib/permissions";
import {
  columnsParam,
  DEFAULT_COLUMNS,
  defaultScope,
  moveRule,
  parseColumns,
  parsePage,
  parseSort,
  parseViewParams,
  scopesFor,
  sortParam,
  type KanbanStatus,
} from "./initiative-views";

const access = (partial: Partial<Access>): Access => ({
  ...NO_ACCESS,
  memberId: "m1",
  ...partial,
});

const def = (key: string, isArchived = false): CustomFieldDef => ({
  id: `id-${key}`,
  entity: "initiative",
  key,
  label: key,
  fieldType: "short_text",
  options: [],
  required: false,
  helpText: null,
  sortOrder: 0,
  isArchived,
});

describe("scopes", () => {
  it("gives every member Led by me and Involving me", () => {
    expect(scopesFor(access({ tiers: ["senator"] }))).toEqual([
      "led",
      "involving",
    ]);
    expect(defaultScope(access({ tiers: ["senator"] }))).toBe("involving");
  });

  it("adds My committee for Committee Leads", () => {
    const lead = access({
      tiers: ["senator", "committee_lead"],
      leadCommitteeIds: ["c1"],
    });
    expect(scopesFor(lead)).toEqual(["led", "involving", "committee"]);
    expect(defaultScope(lead)).toBe("committee");
  });

  it("adds every initiative for Leadership, Executive and Viewer", () => {
    for (const tier of ["leadership", "executive", "viewer"] as const) {
      const a = access({ tiers: [tier] });
      expect(scopesFor(a)).toContain("all");
      expect(defaultScope(a)).toBe("all");
    }
  });

  it("ignores a scope in the URL the person doesn't have", () => {
    const senator = access({ tiers: ["senator"] });
    expect(parseViewParams({ scope: "all" }, senator, []).scope).toBe(
      "involving",
    );
    expect(parseViewParams({ scope: "led" }, senator, []).scope).toBe("led");
  });
});

describe("columns, sort and page", () => {
  it("uses the defaults when cols is absent", () => {
    expect(parseColumns({}, [])).toEqual(DEFAULT_COLUMNS);
  });

  it("keeps known ids in table order and always the title", () => {
    expect(
      parseColumns({ cols: "target,bogus,status,cf.season" }, [
        def("season"),
        def("old", true),
      ]),
    ).toEqual(["title", "status", "target", "cf.season"]);
  });

  it("stores no cols param for the default", () => {
    expect(columnsParam(DEFAULT_COLUMNS, [])).toBeNull();
    expect(columnsParam([...DEFAULT_COLUMNS, "outcome"], [])).toContain(
      "outcome",
    );
  });

  it("reads and writes sort", () => {
    expect(parseSort({ sort: "target" }, [])).toEqual({
      id: "target",
      desc: false,
    });
    expect(parseSort({ sort: "-cf.season" }, [def("season")])).toEqual({
      id: "cf.season",
      desc: true,
    });
    expect(parseSort({ sort: "-bogus" }, [])).toBeNull();
    expect(sortParam({ id: "target", desc: true })).toBe("-target");
    expect(sortParam(null)).toBeNull();
  });

  it("reads the page", () => {
    expect(parsePage({ page: "3" })).toBe(3);
    expect(parsePage({ page: "0" })).toBe(1);
    expect(parsePage({ page: "x" })).toBe(1);
  });
});

describe("moveRule", () => {
  const s = (id: string, kind: KanbanStatus["kind"]): KanbanStatus => ({
    id,
    label: id,
    kind,
  });
  const active = s("active", "active");
  const planned = s("planned", "planned");
  const done = s("done", "done");
  const gone = s("gone", "discontinued");
  const gone2 = s("gone2", "discontinued");
  const base = { canEdit: true, canAbandon: false, abandonStatusId: "gone" };

  it("saves an ordinary move at once", () => {
    expect(moveRule({ ...base, from: planned, to: active })).toEqual({
      allowed: true,
      via: "direct",
    });
  });

  it("asks for an outcome when completing", () => {
    expect(moveRule({ ...base, from: active, to: done })).toEqual({
      allowed: true,
      via: "outcome",
    });
  });

  it("sends abandoning through the Abandon flow, for those allowed", () => {
    expect(
      moveRule({ ...base, canAbandon: true, from: active, to: gone }),
    ).toEqual({ allowed: true, via: "abandon" });
    const refused = moveRule({ ...base, from: active, to: gone });
    expect(refused.allowed).toBe(false);
  });

  it("offers only the status Abandon uses", () => {
    expect(
      moveRule({
        ...base,
        canAbandon: true,
        from: active,
        to: gone2,
      }).allowed,
    ).toBe(false);
  });

  it("refuses abandoning a completed initiative", () => {
    expect(
      moveRule({ ...base, canAbandon: true, from: done, to: gone }).allowed,
    ).toBe(false);
  });

  it("lets only those who may abandon reopen an abandoned initiative", () => {
    expect(moveRule({ ...base, from: gone, to: active }).allowed).toBe(false);
    expect(
      moveRule({ ...base, canAbandon: true, from: gone, to: active }),
    ).toEqual({ allowed: true, via: "direct" });
  });

  it("refuses everything to someone who can't edit", () => {
    expect(
      moveRule({ ...base, canEdit: false, from: planned, to: active }).allowed,
    ).toBe(false);
  });

  it("refuses a drop where the card already is", () => {
    expect(moveRule({ ...base, from: active, to: active }).allowed).toBe(false);
  });
});
