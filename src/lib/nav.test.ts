import { describe, expect, it } from "vitest";
import { tabForPath, tabForShortcut, TABS, visibleTabs } from "./nav";
import { capabilitiesFor, TIERS, type Access, type Tier } from "./permissions";

const accessFor = (tier: Tier): Access => ({
  memberId: "m",
  tiers: [tier],
  capabilities: capabilitiesFor([tier]),
  leadCommitteeIds: [],
  committeeIds: [],
});

describe("navigation", () => {
  it("lists the eight tabs in spec order, with Finance before Settings", () => {
    expect(TABS.map((tab) => tab.label)).toEqual([
      "Home Dashboard",
      "Initiatives",
      "Communications",
      "Committees",
      "Contacts and Departments",
      "Reports and Analytics",
      "Calendar and Follow-Ups",
      "Finance",
      "Settings and Administration",
    ]);
  });

  it("gives G F to Finance for people who see it, and to Calendar for the rest", () => {
    const opens = (tier: Tier) =>
      tabForShortcut(visibleTabs(accessFor(tier)), "f")?.key;
    expect(opens("leadership")).toBe("finance");
    expect(opens("senator")).toBe("calendar");
  });

  it("shows Reports and Settings only to Leadership", () => {
    for (const tier of TIERS) {
      const keys = visibleTabs(accessFor(tier)).map((tab) => tab.key);
      expect(keys.includes("reports")).toBe(tier === "leadership");
      expect(keys.includes("settings")).toBe(tier === "leadership");
      expect(keys.includes("finance")).toBe(tier === "leadership");
      expect(keys).toHaveLength(tier === "leadership" ? 9 : 6);
    }
  });

  it("shows Finance to a non-Leadership member holding finance_access", () => {
    const access = {
      ...accessFor("committee_lead"),
      capabilities: [
        ...capabilitiesFor(["committee_lead"]),
        "finance_access" as const,
      ],
    };
    expect(visibleTabs(access).map((t) => t.key)).toContain("finance");
    expect(visibleTabs(access).map((t) => t.key)).not.toContain("settings");
  });

  it("maps paths to tabs", () => {
    expect(tabForPath("/")?.key).toBe("home");
    expect(tabForPath("/settings/members")?.key).toBe("settings");
    expect(tabForPath("/initiatives/INI-1")?.key).toBe("initiatives");
    expect(tabForPath("/account")).toBeNull();
    expect(tabForPath("/initiativesx")).toBeNull();
  });
});
