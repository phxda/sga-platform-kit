// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc }),
}));

import {
  getCommitteeReportMetrics,
  getDashboardCards,
  getMetricIds,
  getMetrics,
  getPreviousPeriod,
  getSenatorReportMetrics,
} from "./metrics";

const A = "11111111-1111-4111-8111-111111111111";
const DEMO = "33749f81-7de8-439f-fd2c-494707bad37c";

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: [], error: null });
});

describe("getMetrics", () => {
  it("passes the shared filters as p_filters and the clock as p_now", async () => {
    rpc.mockResolvedValue({
      data: [{ key: "roadblocks", group_key: null, value: 1, ids: [DEMO] }],
      error: null,
    });
    const set = await getMetrics({
      filters: { from: "2026-08-24", to: "2026-12-18", committee: [DEMO] },
      keys: ["roadblocks"],
      now: "2026-11-20T17:00:00Z",
    });
    expect(rpc).toHaveBeenCalledWith("metrics", {
      p_filters: { from: "2026-08-24", to: "2026-12-18", committee: [DEMO] },
      p_custom: {},
      p_keys: ["roadblocks"],
      p_now: "2026-11-20T17:00:00Z",
    });
    expect(set.scalars.roadblocks).toEqual({ value: 1, ids: [DEMO] });
  });

  it("rejects unknown keys and malformed ids before calling the database", async () => {
    await expect(
      getMetrics({ keys: ["nope" as "roadblocks"] }),
    ).rejects.toThrow();
    await expect(
      getMetrics({ filters: { committee: ["not-an-id"] } }),
    ).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes per-entity custom field filters", async () => {
    await getMetrics({
      custom: { initiative: { flag: { op: "is", value: true } } },
    });
    expect(rpc.mock.calls[0][1].p_custom).toEqual({
      initiative: { flag: { op: "is", value: true } },
    });
  });

  it("surfaces database errors", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("denied") });
    await expect(getMetrics()).rejects.toThrow("denied");
  });
});

describe("getMetricIds", () => {
  it("asks for one key and returns its ids, or none", async () => {
    rpc.mockResolvedValue({
      data: [{ key: "followups_overdue", group_key: null, value: 1, ids: [A] }],
      error: null,
    });
    expect(await getMetricIds("followups_overdue")).toEqual({
      value: 1,
      ids: [A],
    });
    expect(rpc.mock.calls[0][1].p_keys).toEqual(["followups_overdue"]);
    rpc.mockResolvedValue({ data: [], error: null });
    expect(await getMetricIds("unowned")).toEqual({ value: 0, ids: [] });
  });
});

describe("getDashboardCards", () => {
  it("returns the cards with their change", async () => {
    rpc.mockResolvedValue({
      data: [
        {
          key: "overdue_updates",
          value: 2,
          ids: [A, DEMO],
          previous_value: 5,
          previous_from: "2026-01-20",
          previous_to: "2026-05-15",
        },
      ],
      error: null,
    });
    const cards = await getDashboardCards();
    expect(rpc).toHaveBeenCalledWith("dashboard_cards", {
      p_filters: {},
      p_custom: {},
    });
    expect(cards.cards[0].change).toEqual({ delta: -3, direction: "down" });
  });
});

describe("reports", () => {
  it("validates the member and committee ids", async () => {
    await expect(
      getSenatorReportMetrics({ memberId: "nope" }),
    ).rejects.toThrow();
    await expect(
      getCommitteeReportMetrics({ committeeId: "nope" }),
    ).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("calls the report functions with the member or committee", async () => {
    rpc.mockResolvedValue({
      data: [
        { key: "led", group_key: null, value: 1, ids: [A] },
        { key: "collaboration_updates", group_key: A, value: 0, ids: [] },
      ],
      error: null,
    });
    const senator = await getSenatorReportMetrics({ memberId: DEMO });
    expect(rpc).toHaveBeenLastCalledWith("senator_report_metrics", {
      p_member: DEMO,
      p_filters: {},
    });
    expect(senator.scalars.led?.ids).toEqual([A]);
    expect(senator.groups.collaboration_updates?.[A]).toEqual({
      value: 0,
      ids: [],
    });

    await getCommitteeReportMetrics({ committeeId: DEMO });
    expect(rpc).toHaveBeenLastCalledWith("committee_report_metrics", {
      p_committee: DEMO,
      p_filters: {},
    });
  });
});

describe("getPreviousPeriod", () => {
  it("refuses a period that ends before it starts", async () => {
    await expect(
      getPreviousPeriod({ from: "2026-09-30", to: "2026-09-01" }),
    ).rejects.toThrow();
  });

  it("returns the previous period", async () => {
    rpc.mockReturnValue({
      single: async () => ({
        data: { period_from: "2026-08-02", period_to: "2026-08-31" },
        error: null,
      }),
    });
    expect(
      await getPreviousPeriod({ from: "2026-09-01", to: "2026-09-30" }),
    ).toEqual({ from: "2026-08-02", to: "2026-08-31" });
  });
});
