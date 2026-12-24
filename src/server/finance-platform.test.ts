// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// Task 11.4: finance in the rest of the platform shows nothing to a member without
// finance_access. Each surface is run with access refused and with a database client that
// fails the test if it is touched for finance data.

const rpc = vi.fn();
/** A finished query: awaited as it is, or after .throwOnError(). */
const answers = (data: unknown[]) => {
  const result = Promise.resolve({ data, error: null });
  return Object.assign(result, { throwOnError: () => result });
};
const from = vi.fn();
let allowed = false;

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc, from }),
}));
vi.mock("@/server/finance-access", () => ({
  FINANCE_FORBIDDEN: "You don't have access to finance requests.",
  hasFinanceAccess: async () => allowed,
}));
vi.mock("@/server/exports/http", async () => {
  const { NextResponse } = await import("next/server");
  return {
    problem: (status: number, error: string) =>
      NextResponse.json({ error }, { status }),
    requireMember: async () => ({ memberId: "m" }),
  };
});

import { GET } from "@/app/api/export/csv/[kind]/route";
import {
  getFinanceSummary,
  listFinanceRequests,
  listMyFinanceAttention,
} from "@/server/queries/finance";
import { searchAll } from "@/server/queries/search";
import { NextRequest } from "next/server";

beforeEach(() => {
  allowed = false;
  rpc.mockReset();
  from.mockReset();
  rpc.mockImplementation(() => answers([]));
});

describe("a member without finance access", () => {
  it("search never asks for finance results", async () => {
    await searchAll("Quokka Society");
    const called = rpc.mock.calls.map((c) => c[0]);
    expect(called).toEqual(["search", "search_minutes"]);
  });

  it("search asks for them when access is held, and merges the rows", async () => {
    allowed = true;
    rpc.mockImplementation((name: string) =>
      answers(
        name === "search_finance"
          ? [
              {
                record_type: "finance_request",
                id: "11111111-1111-4111-8111-111111111111",
                ref: "FIN-0001",
                title: "Quokka banquet",
                subtitle: "Quokka Society · $450.00",
                url: "/finance/FIN-0001",
                rank: 1,
                status_kind: "proposed",
                status_label: "Requested",
                is_exact: false,
              },
            ]
          : [],
      ),
    );
    const results = await searchAll("Quokka");
    expect(results.map((r) => r.type)).toEqual(["finance_request"]);
    expect(results[0]?.url).toBe("/finance/FIN-0001");
  });

  it("the finance list, My Work rows and dashboard block are empty and read nothing", async () => {
    const list = await listFinanceRequests({
      q: "",
      statusIds: [],
      contactId: null,
      rso: "",
      overdue: false,
      minAmount: null,
      maxAmount: null,
      includeArchived: false,
      page: 1,
    });
    expect(list.rows).toEqual([]);
    expect(await listMyFinanceAttention("member")).toEqual([]);
    expect(await getFinanceSummary()).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it("the finance CSV is refused with a 403 and holds no rows", async () => {
    const response = await GET(
      new NextRequest("http://localhost/api/export/csv/finance"),
      { params: Promise.resolve({ kind: "finance" }) },
    );
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("FIN-");
    expect(from).not.toHaveBeenCalled();
  });
});
