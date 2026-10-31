import { describe, expect, it } from "vitest";
import {
  cardHref,
  changeText,
  createdAgo,
  daysBetween,
  dueLate,
  ledBy,
  localDay,
  noUpdateFor,
  openFor,
  percentOf,
  periodName,
  sentAgo,
} from "./dashboard";
import { EMPTY_FILTERS } from "./filters";

const TODAY = "2026-10-30";
const AA = "6e8381fd-fed0-482b-9816-6ba81be04573";

describe("dashboard wording", () => {
  it("counts whole calendar days, across months", () => {
    expect(daysBetween("2026-10-07", TODAY)).toBe(23);
    expect(daysBetween("2026-09-30", "2026-10-01")).toBe(1);
    expect(daysBetween(TODAY, TODAY)).toBe(0);
  });

  it("reads a timestamp's day in Baltimore, not UTC", () => {
    // 11:30 PM on Oct 7 in Baltimore is Oct 8 in UTC.
    expect(localDay("2026-10-08T03:30:00Z")).toBe("2026-10-07");
    expect(localDay("2026-10-07")).toBe("2026-10-07");
  });

  it("says ages concretely, with American dates", () => {
    expect(noUpdateFor("2026-10-07T15:00:00Z", TODAY)).toBe(
      "No update for 23 days",
    );
    expect(noUpdateFor("2026-10-29T15:00:00Z", TODAY)).toBe(
      "No update for 1 day",
    );
    expect(openFor("2026-10-22T15:00:00Z", TODAY)).toBe("Open 8 days");
    expect(openFor("2026-10-30T15:00:00Z", TODAY)).toBe("Raised today");
    expect(sentAgo("2026-10-14T15:00:00Z", TODAY)).toBe(
      "Sent Oct 14, 16 days ago",
    );
    expect(dueLate("2026-10-26", TODAY)).toBe("Due Oct 26, 4 days late");
    expect(createdAgo("2026-10-21T15:00:00Z", TODAY)).toBe(
      "Created Oct 21, 9 days ago",
    );
  });

  it("names owners, or none", () => {
    expect(ledBy([])).toBeNull();
    expect(ledBy(["Maya Okafor"])).toBe("Led by Maya Okafor");
    expect(ledBy(["Maya Okafor", "Academic Affairs"])).toBe(
      "Led by Maya Okafor and Academic Affairs",
    );
    expect(ledBy(["A", "B", "C"])).toBe("Led by A, B and C");
  });

  it("describes the change vs. the previous period", () => {
    expect(changeText(6)).toBe("6 more");
    expect(changeText(-1)).toBe("1 fewer");
    expect(changeText(0)).toBe("No change");
    expect(changeText(null)).toBeNull();
  });

  it("names the previous period by its term, else by its dates", () => {
    const terms = [
      { name: "Spring 2026", startsOn: "2026-01-12", endsOn: "2026-05-08" },
    ];
    expect(periodName({ from: "2026-01-12", to: "2026-05-08" }, terms)).toBe(
      "Spring 2026",
    );
    expect(periodName({ from: "2026-07-01", to: "2026-08-23" }, terms)).toBe(
      "Jul 1 – Aug 23, 2026",
    );
  });

  it("rounds legend percentages and survives an empty chart", () => {
    expect(percentOf(8, 40)).toBe(20);
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(0, 0)).toBe(0);
  });

  it("links each card to its list with the same filters", () => {
    const filters = {
      ...EMPTY_FILTERS,
      from: "2026-08-24",
      to: "2026-10-30",
      committee: [AA],
    };
    expect(cardHref("roadblocks", filters)).toBe(
      `/initiatives?from=2026-08-24&to=2026-10-30&committee=${AA}&metric=roadblocks`,
    );
    expect(cardHref("communications_pending", EMPTY_FILTERS)).toBe(
      "/communications?metric=communications_pending",
    );
    expect(cardHref("followups_overdue", EMPTY_FILTERS)).toBe(
      "/calendar?metric=followups_overdue",
    );
    expect(cardHref("blockers_open", EMPTY_FILTERS)).toBe(
      "/initiatives?metric=blockers_open",
    );
  });
});
