import { describe, expect, it } from "vitest";
import { EMPTY_FILTERS } from "@/lib/filters";
import {
  organizationHref,
  parseRecordsParams,
  parseReportType,
  periodFilters,
  recordEntity,
  recordsHref,
  reportKeyLabel,
  formatDays,
} from "@/lib/reports";

const ID = "6f0c1b52-3a7e-4e44-9d5f-0a1b2c3d4e5f";
const OTHER = "11111111-2222-3333-4444-555555555555";

describe("report type", () => {
  it("defaults to the organization report", () => {
    expect(parseReportType(undefined)).toBe("organization");
    expect(parseReportType("nonsense")).toBe("organization");
    expect(parseReportType("senator")).toBe("senator");
    expect(parseReportType(["committee", "senator"])).toBe("committee");
  });
});

describe("which records a number counts", () => {
  it("names the records of every report key", () => {
    expect(recordEntity("senator", "led")).toBe("initiative");
    expect(recordEntity("senator", "progress_updates")).toBe("progress_update");
    expect(recordEntity("senator", "tasks_outstanding")).toBe("task");
    expect(recordEntity("senator", "communications_logged")).toBe(
      "communication",
    );
    expect(recordEntity("committee", "outstanding")).toBe("task");
    expect(recordEntity("committee", "goals_at_risk")).toBe("initiative");
    expect(recordEntity("organization", "avg_days_to_close")).toBe(
      "initiative",
    );
  });

  it("knows nothing of a key the report does not have", () => {
    expect(recordEntity("senator", "active")).toBeNull();
    expect(recordEntity("committee", "led")).toBeNull();
    expect(recordEntity("organization", "__proto__")).toBeNull();
  });
});

describe("links to the records behind a number", () => {
  const filters = periodFilters(EMPTY_FILTERS, {
    from: "2026-08-24",
    to: "2026-12-18",
  });

  it("round-trips a Senator number", () => {
    const href = recordsHref(
      {
        report: "senator",
        key: "collaboration_updates",
        group: ID,
        subject: OTHER,
      },
      filters,
    );
    expect(href.startsWith("/report-records?")).toBe(true);
    const params = new URL(href, "http://x").searchParams;
    expect(params.get("from")).toBe("2026-08-24");
    expect(parseRecordsParams(params)).toEqual({
      report: "senator",
      key: "collaboration_updates",
      group: ID,
      subject: OTHER,
    });
  });

  it("needs a subject for a Senator or committee report, and none for the organization", () => {
    expect(
      parseRecordsParams(new URLSearchParams("report=committee&key=active")),
    ).toBeNull();
    expect(
      parseRecordsParams(
        new URLSearchParams(`report=committee&key=active&subject=nope`),
      ),
    ).toBeNull();
    expect(
      parseRecordsParams(
        new URLSearchParams(
          `report=organization&key=avg_days_to_close&subject=${ID}`,
        ),
      ),
    ).toEqual({ report: "organization", key: "avg_days_to_close" });
  });

  it("refuses a hand-edited link", () => {
    for (const query of [
      "report=senator&key=led",
      `report=senator&key=nope&subject=${ID}`,
      `report=other&key=led&subject=${ID}`,
      `report=senator&key=led&subject=${ID}&group=a/b`,
      "",
    ])
      expect(parseRecordsParams(new URLSearchParams(query))).toBeNull();
  });

  it("opens the Home Dashboard's list when there is one, else the records page", () => {
    expect(organizationHref("initiatives_completed", filters)).toMatch(
      /^\/initiatives\?.*metric=initiatives_completed/,
    );
    expect(organizationHref("status_distribution", filters, ID)).toMatch(
      /metric=status_distribution&group=/,
    );
    expect(organizationHref("avg_days_to_close", filters)).toMatch(
      /^\/report-records\?.*report=organization&key=avg_days_to_close/,
    );
  });
});

describe("wording", () => {
  it("labels a number for the records page", () => {
    expect(reportKeyLabel("senator", "led")).toBe("Initiatives led");
    expect(reportKeyLabel("senator", "workload_tasks")).toBe("Open tasks");
    expect(reportKeyLabel("committee", "active")).toBe("Active initiatives");
    expect(reportKeyLabel("organization", "initiatives_completed")).toBe(
      "Completed",
    );
  });

  it("words an average", () => {
    expect(formatDays(null)).toBe("n/a");
    expect(formatDays(1)).toBe("1 day");
    expect(formatDays(12.5)).toBe("12.5 days");
  });
});
