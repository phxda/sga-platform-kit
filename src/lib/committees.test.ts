import { describe, expect, it } from "vitest";
import { NO_ACCESS, TIER_CAPABILITIES, type Access } from "@/lib/permissions";
import {
  canSeeCommitteeMinutes,
  canSeeCommitteeReport,
  committeeLanding,
  formatProgress,
  parseTab,
  tabsFor,
} from "@/lib/committees";

const AA = "11111111-1111-4111-8111-111111111111";
const SS = "22222222-2222-4222-8222-222222222222";

function access(
  tier: "senator" | "committee_lead" | "leadership" | "viewer",
  leads: string[] = [],
): Access {
  return {
    ...NO_ACCESS,
    memberId: "m",
    tiers: [tier],
    capabilities: [...TIER_CAPABILITIES[tier]],
    leadCommitteeIds: leads,
  };
}

describe("committee report audience", () => {
  it("is Leadership, or a lead of that committee", () => {
    expect(canSeeCommitteeReport(access("leadership"), AA)).toBe(true);
    expect(canSeeCommitteeReport(access("committee_lead", [AA]), AA)).toBe(
      true,
    );
    expect(canSeeCommitteeReport(access("committee_lead", [AA]), SS)).toBe(
      false,
    );
    expect(canSeeCommitteeReport(access("senator"), AA)).toBe(false);
    expect(canSeeCommitteeReport(access("viewer"), AA)).toBe(false);
    expect(canSeeCommitteeReport(NO_ACCESS, AA)).toBe(false);
  });

  it("offers Assignments and Report only to that audience", () => {
    expect(tabsFor(access("senator"), AA)).toEqual([
      "members",
      "initiatives",
      "communications",
    ]);
    expect(tabsFor(access("committee_lead", [AA]), AA)).toContain("report");
    expect(tabsFor(access("committee_lead", [AA]), SS)).not.toContain(
      "assignments",
    );
  });
});

describe("the Minutes tab", () => {
  it("is for the committee's members and Leadership, who read its minutes", () => {
    const member = { ...access("senator"), committeeIds: [AA] };
    expect(canSeeCommitteeMinutes(member, AA)).toBe(true);
    expect(canSeeCommitteeMinutes(member, SS)).toBe(false);
    expect(canSeeCommitteeMinutes(access("leadership"), SS)).toBe(true);
    expect(canSeeCommitteeMinutes(access("senator"), AA)).toBe(false);
    expect(canSeeCommitteeMinutes(NO_ACCESS, AA)).toBe(false);
    expect(tabsFor(member, AA)).toEqual([
      "members",
      "initiatives",
      "communications",
      "minutes",
    ]);
    expect(tabsFor(access("leadership"), AA)).toEqual([
      "members",
      "initiatives",
      "communications",
      "minutes",
      "assignments",
      "report",
    ]);
  });
});

describe("parseTab", () => {
  it("falls back to Members for unknown or unoffered tabs", () => {
    const offered = tabsFor(access("senator"), AA);
    expect(parseTab("initiatives", offered)).toBe("initiatives");
    expect(parseTab("report", offered)).toBe("members");
    expect(parseTab(undefined, offered)).toBe("members");
    expect(parseTab(["communications", "x"], offered)).toBe("communications");
  });
});

describe("committeeLanding", () => {
  it("sends a lead of exactly one committee to it", () => {
    expect(committeeLanding(access("committee_lead", [AA]), false)).toEqual({
      redirectTo: `/committees/${AA}`,
      ledIds: [AA],
    });
  });
  it("shows the index to everyone else, or when asked", () => {
    expect(
      committeeLanding(access("committee_lead", [AA]), true).redirectTo,
    ).toBeNull();
    expect(
      committeeLanding(access("committee_lead", [AA, SS]), false).redirectTo,
    ).toBeNull();
    expect(committeeLanding(access("senator"), false).redirectTo).toBeNull();
    expect(committeeLanding(access("leadership"), false).redirectTo).toBeNull();
  });
});

describe("formatProgress", () => {
  it("rounds a fraction to a percentage", () => {
    expect(formatProgress(0.3333)).toBe("33%");
    expect(formatProgress(1)).toBe("100%");
    expect(formatProgress(null)).toBe("n/a");
  });
});
