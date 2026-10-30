import { describe, expect, it } from "vitest";
import { tabForPath, TABS, visibleTabs } from "./nav";
import { capabilitiesFor, TIERS, type Access, type Tier } from "./permissions";

const accessFor = (tier: Tier): Access => ({
  memberId: "m",
  tiers: [tier],
  capabilities: capabilitiesFor([tier]),
  leadCommitteeIds: [],
  committeeIds: [],
});

describe("navigation", () => {
  it("lists the eight tabs in spec order", () => {
    expect(TABS.map((tab) => tab.label)).toEqual([
      "Home Dashboard",
      "Initiatives",
      "Communications",
      "Committees",
      "Contacts and Departments",
      "Reports and Analytics",
      "Calendar and Follow-Ups",
      "Settings and Administration",
    ]);
  });

  it("shows Reports and Settings only to Leadership", () => {
    for (const tier of TIERS) {
      const keys = visibleTabs(accessFor(tier)).map((tab) => tab.key);
      expect(keys.includes("reports")).toBe(tier === "leadership");
      expect(keys.includes("settings")).toBe(tier === "leadership");
      expect(keys).toHaveLength(tier === "leadership" ? 8 : 6);
    }
  });

  it("maps paths to tabs", () => {
    expect(tabForPath("/")?.key).toBe("home");
    expect(tabForPath("/settings/members")?.key).toBe("settings");
    expect(tabForPath("/initiatives/INI-1")?.key).toBe("initiatives");
    expect(tabForPath("/account")).toBeNull();
    expect(tabForPath("/initiativesx")).toBeNull();
  });
});
