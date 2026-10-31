import { describe, expect, it } from "vitest";
import {
  buildGroups,
  flattenGroups,
  MAX_RECENTS,
  matchActions,
  pushRecent,
  readRecents,
  searchResponseSchema,
  type SearchResult,
} from "./search";

const result = (over: Partial<SearchResult> = {}): SearchResult => ({
  type: "initiative",
  id: "00000000-0000-0000-0000-000000000001",
  ref: "INI-0042",
  title: "Textbook rental pilot",
  subtitle: "Academic Affairs",
  url: "/initiatives/INI-0042",
  statusKind: "active",
  statusLabel: "In Progress",
  exact: false,
  ...over,
});

const ALL_ACTIONS = [
  "initiative",
  "communication",
  "contact",
  "decision",
  "update",
  "follow-up",
  "meeting",
  "document",
] as const;

class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

describe("matchActions", () => {
  it("finds an action by the start of its words", () => {
    expect(matchActions("log comm", ALL_ACTIONS).map((a) => a.key)).toEqual([
      "communication",
    ]);
  });

  it("offers nothing the member's tier cannot use", () => {
    expect(matchActions("log", ["initiative"])).toEqual([]);
    expect(matchActions("", ["contact", "decision"]).map((a) => a.key)).toEqual(
      ["contact", "decision"],
    );
  });

  it("returns every offered action for empty text", () => {
    expect(matchActions("  ", ALL_ACTIONS)).toHaveLength(8);
  });
});

describe("buildGroups", () => {
  const base = {
    recents: [],
    offeredActions: ALL_ACTIONS,
    tabs: [
      { label: "Initiatives", href: "/initiatives" },
      { label: "Communications", href: "/communications" },
    ],
  };

  it("shows recent items, then every action, for empty text", () => {
    const groups = buildGroups({
      ...base,
      query: "",
      results: [],
      recents: [
        {
          url: "/initiatives/INI-0042",
          title: "Pilot",
          ref: "INI-0042",
          at: 1,
        },
      ],
    });
    expect(groups.map((g) => g.id)).toEqual(["recent", "actions"]);
    expect(groups[1].items).toHaveLength(8);
  });

  it("puts the exact record first and leaves it out of its own group", () => {
    const exact = result({ exact: true });
    const other = result({
      id: "00000000-0000-0000-0000-000000000002",
      ref: "INI-0043",
    });
    const groups = buildGroups({
      ...base,
      query: "ini-42",
      results: [other, exact],
    });
    expect(groups.map((g) => g.id)).toEqual(["exact", "initiative"]);
    expect(groups[0].items).toHaveLength(1);
    expect(groups[1].items).toHaveLength(1);
  });

  it("orders result groups by type and adds matching actions and tabs", () => {
    const groups = buildGroups({
      ...base,
      query: "communication",
      results: [
        result({ type: "contact", id: "c", ref: "CON-0001" }),
        result({ type: "initiative" }),
        result({ type: "communication", id: "m", ref: "COM-0001" }),
      ],
    });
    expect(groups.map((g) => g.id)).toEqual([
      "actions",
      "initiative",
      "communication",
      "contact",
      "goto",
    ]);
    expect(flattenGroups(groups).map((i) => i.id)).toContain(
      "action:communication",
    );
  });

  it("is empty when nothing matches", () => {
    expect(
      buildGroups({ ...base, query: "zzzz", results: [], offeredActions: [] }),
    ).toEqual([]);
  });
});

describe("recent items", () => {
  it("keeps the newest first, once per page, and at most eight", () => {
    const storage = new MemoryStorage();
    for (let i = 0; i < 12; i++) {
      pushRecent(
        "m1",
        { url: `/initiatives/INI-${i}`, title: `T${i}`, ref: null },
        i,
        storage,
      );
    }
    pushRecent(
      "m1",
      { url: "/initiatives/INI-5", title: "T5 again", ref: null },
      99,
      storage,
    );
    const recents = readRecents("m1", storage);
    expect(recents).toHaveLength(MAX_RECENTS);
    expect(recents[0]).toMatchObject({
      url: "/initiatives/INI-5",
      title: "T5 again",
    });
    expect(recents.filter((r) => r.url === "/initiatives/INI-5")).toHaveLength(
      1,
    );
  });

  it("is per member", () => {
    const storage = new MemoryStorage();
    pushRecent(
      "a",
      { url: "/contacts/CON-1", title: "A's", ref: null },
      1,
      storage,
    );
    expect(readRecents("b", storage)).toEqual([]);
  });

  it("survives broken or unavailable storage", () => {
    const storage = new MemoryStorage();
    storage.setItem("sga.recent.a", "{not json");
    expect(readRecents("a", storage)).toEqual([]);
    storage.setItem("sga.recent.a", JSON.stringify([{ url: "javascript:1" }]));
    expect(readRecents("a", storage)).toEqual([]);
    expect(readRecents("a", null)).toEqual([]);
    expect(
      pushRecent("a", { url: "/x", title: "x", ref: null }, 1, null),
    ).toHaveLength(1);
  });
});

describe("searchResponseSchema", () => {
  it("accepts only same-site result links", () => {
    const row = { ...result(), url: "https://elsewhere.example/x" };
    expect(searchResponseSchema.safeParse({ results: [row] }).success).toBe(
      false,
    );
    expect(
      searchResponseSchema.safeParse({ results: [result()] }).success,
    ).toBe(true);
  });
});
