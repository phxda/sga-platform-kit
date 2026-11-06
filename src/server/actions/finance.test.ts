import { beforeEach, describe, expect, it, vi } from "vitest";

const from = vi.fn();
const rpc = vi.fn();
let allowed = false;

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from, rpc }),
}));
vi.mock("@/server/finance-access", async () => {
  const { fail } = await import("@/lib/action-result");
  return {
    financeRefusal: async () =>
      allowed
        ? null
        : fail("forbidden", "You don't have access to finance requests."),
  };
});
vi.mock("@/server/actions/documents", () => ({
  attachLink: vi.fn(async () => ({ ok: true, data: { id: "x" } })),
  attachUploadedFile: vi.fn(async () => ({ ok: true, data: { id: "x" } })),
  discardUpload: vi.fn(async () => ({ ok: true, data: { ok: true } })),
  prepareDocumentUpload: vi.fn(async () => ({ ok: true, data: {} })),
}));

import * as actions from "./finance";

const id = "11111111-1111-4111-8111-111111111111";
const inputs: Record<string, unknown> = {
  createFinanceRequest: { title: "T", description: "D", requestedAmount: "10" },
  editFinanceRequest: { id, title: "New" },
  addFinanceAction: { financeRequestId: id, note: "n" },
  changeFinanceStatus: { financeRequestId: id, note: "n", statusId: id },
  setFinanceRequestArchived: { id, archived: true },
  prepareFinanceDocumentUpload: {
    fileName: "a.pdf",
    mimeType: "application/pdf",
    sizeBytes: 5,
  },
  attachFinanceFile: {
    documentId: id,
    fileName: "a.pdf",
    title: "A",
    financeRequestId: id,
  },
  attachFinanceLink: {
    title: "A",
    url: "https://example.com",
    financeRequestId: id,
  },
  discardFinanceUpload: `${id}/a.pdf`,
  detachFinanceDocument: { linkId: id, financeRequestId: id },
  linkFinanceRecord: {
    financeRequestId: id,
    to: { type: "initiative", id },
  },
  unlinkFinanceRecord: { linkId: id, financeRequestId: id },
};

describe("finance actions without finance_access", () => {
  beforeEach(() => {
    from.mockClear();
    allowed = false;
  });

  it.each(Object.keys(inputs))(
    "%s refuses and touches nothing",
    async (name) => {
      const fn = (
        actions as unknown as Record<
          string,
          (i: unknown) => Promise<{ ok: boolean; error?: { code: string } }>
        >
      )[name]!;
      const r = await fn(inputs[name]);
      expect(r.ok).toBe(false);
      expect(r.error?.code).toBe("forbidden");
      expect(from).not.toHaveBeenCalled();
    },
  );

  it("every exported action is covered by this test", () => {
    expect(Object.keys(actions).sort()).toEqual(Object.keys(inputs).sort());
  });
});

describe("finance actions with finance_access", () => {
  beforeEach(() => {
    from.mockReset();
    rpc.mockReset();
    allowed = true;
  });

  it("validates before writing", async () => {
    const r = await actions.createFinanceRequest({
      title: "",
      description: "d",
      requestedAmount: "1",
    });
    expect(r.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("stores the requested amount as integer cents", async () => {
    const single = vi.fn(async () => ({
      data: { id, ref: "FIN-0001" },
      error: null,
    }));
    const insert = vi.fn(() => ({ select: () => ({ single }) }));
    from.mockImplementation(() => ({ insert }));
    const r = await actions.createFinanceRequest({
      title: "T",
      description: "D",
      requestedAmount: "1,250.50",
      statusId: id,
    });
    expect(r.ok).toBe(true);
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        requested_amount_cents: 125050,
        status_id: id,
      }),
    );
  });

  it("maps a closing-without-outcome database error", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: {
        code: "SG010",
        message: "Add an outcome note before closing a finance request",
      },
    });
    const r = await actions.changeFinanceStatus({
      financeRequestId: id,
      note: "Paid",
      statusId: id,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("finance_outcome_required");
  });

  it("saves the note, amount and action in one database call, and writes nothing else when it fails", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "23503", message: "insert failed" },
    });
    const r = await actions.addFinanceAction({
      financeRequestId: id,
      note: "Paid out",
      statusId: id,
      outcomeNote: "Paid in full",
      approvedAmount: "100",
    });
    expect(r.ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(
      "record_finance_action",
      expect.objectContaining({
        p_outcome_note: "Paid in full",
        p_approved_cents: 10000,
        p_note: "Paid out",
      }),
    );
    expect(from).not.toHaveBeenCalled();
  });

  it("refuses an SGA contact who has no finance access", async () => {
    const other = "33333333-3333-4333-8333-333333333333";
    rpc.mockResolvedValue({ data: [id], error: null });
    const created = await actions.createFinanceRequest({
      title: "T",
      description: "D",
      requestedAmount: "10",
      sgaContactMemberId: other,
    });
    expect(created.ok).toBe(false);
    if (!created.ok) expect(created.error.message).toMatch(/finance access/);
    const edited = await actions.editFinanceRequest({
      id,
      sgaContactMemberId: other,
    });
    expect(edited.ok).toBe(false);
    if (!edited.ok) expect(edited.error.message).toMatch(/finance access/);
    expect(from).not.toHaveBeenCalled();
  });

  it("accepts an SGA contact who has finance access", async () => {
    const single = vi.fn(async () => ({
      data: { id, ref: "FIN-0001" },
      error: null,
    }));
    from.mockImplementation(() => ({
      insert: () => ({ select: () => ({ single }) }),
    }));
    rpc.mockResolvedValue({ data: [id], error: null });
    const r = await actions.createFinanceRequest({
      title: "T",
      description: "D",
      requestedAmount: "10",
      statusId: id,
      sgaContactMemberId: id,
    });
    expect(r.ok).toBe(true);
  });
});
