import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let finance = false;
const FIN_ID = "22222222-2222-4222-8222-222222222222";
const INI_ID = "11111111-1111-4111-8111-111111111111";
const finTable = vi.fn();

vi.mock("@/server/finance-access", () => ({
  hasFinanceAccess: async () => finance,
}));
vi.mock("@/server/queries/members", () => ({ getMyAccess: vi.fn() }));
vi.mock("@/server/queries/directory", () => ({ safeSearch: (q: string) => q }));
/** A finished query: awaited as it is, or after .throwOnError(). */
const answers = (data: unknown[]) => {
  const result = Promise.resolve({ data });
  return Object.assign(result, { throwOnError: () => result });
};
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      if (table === "record_links_both") {
        const b = {
          select: () => b,
          eq: () => b,
          order: () =>
            answers([
              {
                link_id: "l1",
                linked_type: "finance_request",
                linked_id: FIN_ID,
                note: null,
                created_at: "2026-01-01",
              },
            ]),
        };
        return b;
      }
      if (table === "finance_requests") {
        finTable();
        return {
          select: () => ({
            in: () =>
              answers([{ id: FIN_ID, ref: "FIN-0001", title: "Chess travel" }]),
          }),
        };
      }
      return { select: () => ({ in: () => answers([]) }) };
    },
  }),
}));

import { getLinkedRecords } from "./links";

describe("getLinkedRecords with a finance end", () => {
  beforeEach(() => finTable.mockClear());

  it("shows the finance request to members with finance access", async () => {
    finance = true;
    const r = await getLinkedRecords("initiative", INI_ID);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      type: "finance_request",
      ref: "FIN-0001",
      title: "Chess travel",
      href: "/finance/FIN-0001",
    });
  });

  it("shows nothing, and looks nothing up, for everyone else", async () => {
    finance = false;
    const r = await getLinkedRecords("initiative", INI_ID);
    expect(r).toEqual([]);
    expect(finTable).not.toHaveBeenCalled();
  });
});
