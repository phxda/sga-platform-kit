import { describe, expect, it } from "vitest";
import { EMPTY_FILTERS } from "./filters";
import {
  metricHref,
  metricLabel,
  parseMetricParam,
  withoutMetric,
} from "./metric-links";

const STATUS = "1fb06cb4-29b5-411c-aeb3-b72bca029cd9";

describe("metric links", () => {
  it("reads the metric a list can show, and ignores the rest", () => {
    expect(
      parseMetricParam({ metric: "overdue_updates" }, "initiatives"),
    ).toEqual({ key: "overdue_updates" });
    expect(
      parseMetricParam(
        new URLSearchParams("metric=blockers_open"),
        "initiatives",
      ),
    ).toEqual({ key: "blockers_open" });
    // Another list's metric, or an unknown key, opens the plain list.
    expect(
      parseMetricParam({ metric: "communications_active" }, "initiatives"),
    ).toBeNull();
    expect(
      parseMetricParam({ metric: "overdue_updates" }, "communications"),
    ).toBeNull();
    expect(
      parseMetricParam({ metric: "avg_days_to_close" }, "initiatives"),
    ).toBeNull();
    expect(parseMetricParam({ metric: "nonsense" }, "tasks")).toBeNull();
    expect(parseMetricParam({}, "tasks")).toBeNull();
    expect(parseMetricParam({ metric: "followups_overdue" }, "tasks")).toEqual({
      key: "followups_overdue",
    });
  });

  it("needs a well-formed group for a grouped metric", () => {
    expect(
      parseMetricParam(
        { metric: "status_distribution", group: STATUS },
        "initiatives",
      ),
    ).toEqual({ key: "status_distribution", group: STATUS });
    expect(
      parseMetricParam(
        { metric: "kind_distribution", group: "active" },
        "initiatives",
      ),
    ).toEqual({ key: "kind_distribution", group: "active" });
    expect(
      parseMetricParam({ metric: "status_distribution" }, "initiatives"),
    ).toBeNull();
    expect(
      parseMetricParam(
        { metric: "status_distribution", group: "'; drop" },
        "initiatives",
      ),
    ).toBeNull();
    // A scalar metric ignores a stray group.
    expect(
      parseMetricParam({ metric: "unowned", group: STATUS }, "initiatives"),
    ).toEqual({ key: "unowned" });
  });

  it("writes the list link with the filters, the group and extra params", () => {
    expect(
      metricHref(
        { key: "status_distribution", group: STATUS },
        { ...EMPTY_FILTERS, from: "2026-08-24" },
      ),
    ).toBe(
      `/initiatives?from=2026-08-24&metric=status_distribution&group=${STATUS}`,
    );
    expect(
      metricHref({ key: "initiatives_completed" }, EMPTY_FILTERS, {
        view: "completed",
      }),
    ).toBe("/initiatives?metric=initiatives_completed&view=completed");
  });

  it("drops the metric (and paging) to show the full list", () => {
    expect(
      withoutMetric(
        "/initiatives",
        `from=2026-08-24&metric=status_distribution&group=${STATUS}&page=2&view=kanban`,
      ),
    ).toBe("/initiatives?from=2026-08-24&view=kanban");
    expect(withoutMetric("/calendar", "metric=followups_overdue")).toBe(
      "/calendar",
    );
  });

  it("names what the list shows", () => {
    expect(metricLabel({ key: "overdue_updates" })).toBe("Overdue updates");
    expect(metricLabel({ key: "blockers_open" })).toBe("Unresolved blockers");
    expect(
      metricLabel({ key: "status_distribution", group: STATUS }, "In Progress"),
    ).toBe("Status: In Progress");
    expect(
      metricLabel({ key: "outcome_distribution", group: STATUS }, "Successful"),
    ).toBe("Outcome: Successful");
  });
});
