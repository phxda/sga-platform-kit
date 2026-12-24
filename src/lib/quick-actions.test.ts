import { describe, expect, it } from "vitest";
import { capabilitiesFor, type Access, type Tier } from "./permissions";
import {
  QUICK_ACTIONS,
  quickActionForLetter,
  quickActionsFor,
  recordFromPath,
} from "./quick-actions";

const as = (...tiers: Tier[]): Access => ({
  memberId: "00000000-0000-0000-0000-000000000001",
  tiers,
  capabilities: capabilitiesFor(tiers),
  leadCommitteeIds: [],
  committeeIds: [],
});

describe("the +New menu", () => {
  it("offers the spec's four first, then the rest of its six common tasks", () => {
    expect(QUICK_ACTIONS.map((a) => a.label)).toEqual([
      "New initiative",
      "Log communication",
      "Add contact",
      "Record decision",
      "Post update",
      "Add follow-up",
      "Record meeting outcome",
      "Upload or link document",
      "Upload minutes",
    ]);
  });

  it("gives every action its own letter", () => {
    const letters = QUICK_ACTIONS.map((a) => a.letter);
    expect(new Set(letters).size).toBe(letters.length);
  });

  it("hides what a tier can't use", () => {
    expect(quickActionsFor(as("viewer"), { minutes: true })).toEqual([]);
    expect(quickActionsFor(as("executive"), { minutes: true })).toEqual([
      "communication",
      "contact",
      "decision",
      "follow-up",
      "meeting",
      "document",
      "minutes",
    ]);
    expect(quickActionsFor(as("senator"), { minutes: true })).toEqual(
      QUICK_ACTIONS.map((a) => a.key),
    );
    expect(
      quickActionsFor(as("viewer", "leadership"), { minutes: true }),
    ).toHaveLength(9);
    expect(quickActionsFor(as("leadership"), { minutes: false })).not.toContain(
      "minutes",
    );
  });

  it("maps a letter to an offered action only", () => {
    expect(quickActionForLetter("l", ["communication"])).toBe("communication");
    expect(quickActionForLetter("I", ["communication"])).toBeNull();
    expect(quickActionForLetter("m", ["meeting", "initiative"])).toBe(
      "meeting",
    );
    expect(quickActionForLetter("z", ["meeting"])).toBeNull();
  });
});

describe("recordFromPath", () => {
  it("reads the record a page shows", () => {
    expect(recordFromPath("/initiatives/INI-0042")).toEqual({
      type: "initiative",
      ref: "INI-0042",
    });
    expect(recordFromPath("/contacts/con-7/edit")).toEqual({
      type: "contact",
      ref: "CON-0007",
    });
    expect(recordFromPath("/communications/COM-0108")?.type).toBe(
      "communication",
    );
    expect(recordFromPath("/departments/DEP-0003")?.type).toBe("department");
    expect(recordFromPath("/decisions/DEC-0001")?.type).toBe("decision");
  });

  it("gives null for lists, new pages and mismatched IDs", () => {
    expect(recordFromPath("/")).toBeNull();
    expect(recordFromPath("/initiatives")).toBeNull();
    expect(recordFromPath("/initiatives/new")).toBeNull();
    expect(recordFromPath("/contacts/INI-0042")).toBeNull();
    expect(recordFromPath("/committees/INI-0042")).toBeNull();
  });
});
