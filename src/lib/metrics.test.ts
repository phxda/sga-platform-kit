// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  changeVs,
  COMMITTEE_REPORT_KEYS,
  COMMITTEE_WORKLOAD_KEYS,
  DASHBOARD_CARD_KEYS,
  DASHBOARD_ROW_KEYS,
  dashboardCardRowSchema,
  GROUPED_METRIC_KEYS,
  isListMetric,
  METRIC_KEYS,
  metricRowSchema,
  METRICS,
  NEEDS_ATTENTION_KEYS,
  SCALAR_METRIC_KEYS,
  SENATOR_COLLABORATION_KEYS,
  SENATOR_REPORT_KEYS,
  toDashboardCards,
  toMetricSet,
} from "./metrics";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
// A demo-seed id: a valid Postgres uuid that is not an RFC 4122 variant.
const DEMO = "33749f81-7de8-439f-fd2c-494707bad37c";

const root = fileURLToPath(new URL("../../", import.meta.url));
const migration = readdirSync(join(root, "supabase/migrations"))
  .filter((f) => f.endsWith("_metrics.sql"))
  .map((f) => readFileSync(join(root, "supabase/migrations", f), "utf8"))
  .join("\n");

describe("metric keys", () => {
  it("names the seven dashboard cards of ARCHITECTURE.md 8", () => {
    expect(DASHBOARD_CARD_KEYS).toHaveLength(7);
    expect(DASHBOARD_ROW_KEYS).toEqual([
      "initiatives_total",
      "initiatives_in_progress",
      "initiatives_completed",
      "roadblocks",
      "overdue_updates",
      "communications_active",
      "communications_pending",
      "followups_overdue",
    ]);
  });

  it("names the spec's five Needs attention groups", () => {
    expect(NEEDS_ATTENTION_KEYS).toHaveLength(5);
  });

  it("describes every key", () => {
    expect(Object.keys(METRICS).sort()).toEqual([...METRIC_KEYS].sort());
    for (const key of GROUPED_METRIC_KEYS)
      expect(METRICS[key].group).toBeTruthy();
  });

  it("matches the keys the SQL functions return", () => {
    for (const key of [
      ...METRIC_KEYS,
      ...SENATOR_REPORT_KEYS,
      ...SENATOR_COLLABORATION_KEYS,
      ...COMMITTEE_REPORT_KEYS,
      ...COMMITTEE_WORKLOAD_KEYS,
    ]) {
      expect(migration, key).toContain(`'${key}'`);
    }
  });

  it("opens lists only for counts", () => {
    expect(isListMetric("roadblocks")).toBe(true);
    expect(isListMetric("avg_days_to_close")).toBe(false);
    expect(isListMetric("by_committee")).toBe(false);
    expect(isListMetric("nonsense")).toBe(false);
    expect(SCALAR_METRIC_KEYS.filter(isListMetric)).toHaveLength(
      SCALAR_METRIC_KEYS.length - 1,
    );
  });
});

describe("rows", () => {
  it("parses SQL rows, numeric strings included, and demo-seed ids", () => {
    const row = metricRowSchema.parse({
      key: "avg_days_to_close",
      group_key: null,
      value: "65.7",
      ids: [A, DEMO],
    });
    expect(row.value).toBe(65.7);
    expect(
      metricRowSchema.parse({ key: "x", group_key: null, value: null, ids: [] })
        .value,
    ).toBeNull();
    expect(() =>
      metricRowSchema.parse({
        key: "x",
        group_key: null,
        value: 1,
        ids: ["no"],
      }),
    ).toThrow();
  });

  it("groups scalar and grouped rows", () => {
    const set = toMetricSet<"roadblocks", "by_committee">([
      { key: "roadblocks", group_key: null, value: 2, ids: [A, B] },
      { key: "by_committee", group_key: A, value: 1, ids: [B] },
      { key: "by_committee", group_key: B, value: 2, ids: [A, B] },
    ]);
    expect(set.scalars.roadblocks).toEqual({ value: 2, ids: [A, B] });
    expect(set.groups.by_committee?.[B]).toEqual({ value: 2, ids: [A, B] });
    expect(Object.keys(set.groups.by_committee ?? {})).toHaveLength(2);
  });
});

describe("change vs previous period", () => {
  it("gives the difference and its direction", () => {
    expect(changeVs(9, 6)).toEqual({ delta: 3, direction: "up" });
    expect(changeVs(2, 5)).toEqual({ delta: -3, direction: "down" });
    expect(changeVs(4, 4)).toEqual({ delta: 0, direction: "same" });
    expect(changeVs(65.7, 60.2)).toEqual({ delta: 5.5, direction: "up" });
    expect(changeVs(null, 3)).toEqual({ delta: null, direction: "none" });
  });

  it("builds the cards with labels and the previous period", () => {
    const rows = [
      {
        key: "initiatives_total",
        value: 9,
        ids: [A],
        previous_value: 0,
        previous_from: "2026-01-20",
        previous_to: "2026-05-15",
      },
      {
        key: "communications_pending",
        value: 3,
        ids: [B],
        previous_value: 3,
        previous_from: "2026-01-20",
        previous_to: "2026-05-15",
      },
    ].map((r) => dashboardCardRowSchema.parse(r));
    const cards = toDashboardCards(rows);
    expect(cards.previousPeriod).toEqual({
      from: "2026-01-20",
      to: "2026-05-15",
    });
    expect(cards.cards[0]).toMatchObject({
      key: "initiatives_total",
      label: "Total initiatives in period",
      value: 9,
      previous: 0,
      change: { delta: 9, direction: "up" },
    });
    expect(cards.cards[1].change.direction).toBe("same");
  });
});
