import { beforeEach, describe, expect, it, vi } from "vitest";

const remove = vi.fn(async () => ({ error: null }));
const download = vi.fn(async () => ({ data: null, error: null }));
const rpc = vi.fn();
const runMinutes = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/permissions", () => ({ can: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc,
    storage: {
      from: () => ({
        list: async () => ({
          data: [
            {
              name: "minutes.pdf",
              metadata: { size: 1024, mimetype: "application/pdf" },
            },
          ],
        }),
        download,
        remove,
      }),
    },
  }),
}));
vi.mock("@/server/queries/members", () => ({
  getMyAccess: async () => ({ memberId: "member-1" }),
  getMemberDirectory: async () => [],
}));
vi.mock("@/server/queries/people", () => ({ listCommittees: async () => [] }));
vi.mock("@/server/queries/autofill", () => ({ getMinutesGate: vi.fn() }));
vi.mock("@/server/queries/minutes", () => ({ hasMinutesKey: () => true }));
vi.mock("@/server/queries/config-lists", () => ({ getConfigList: vi.fn() }));
vi.mock("@/server/queries/custom-fields", () => ({
  getCustomFieldDefs: vi.fn(),
}));
vi.mock("@/server/minutes/extract", () => ({
  createMinutesClient: vi.fn(),
  extractMinutes: vi.fn(),
}));
vi.mock("@/server/minutes/run", () => ({
  runMinutes: (...args: unknown[]) => runMinutes(...args),
}));

import { processMinutes } from "./minutes";

const DOCUMENT_ID = "11111111-1111-4111-8111-111111111111";
const input = {
  committeeId: "22222222-2222-4222-8222-222222222222",
  meetingDate: "2026-09-12",
  title: "AA, September 12",
  source: { kind: "file", documentId: DOCUMENT_ID, fileName: "minutes.pdf" },
};

describe("processMinutes with an uploaded file", () => {
  beforeEach(() => {
    remove.mockClear();
    download.mockClear();
    rpc.mockReset();
    runMinutes.mockReset();
  });

  it("refuses a file that already belongs to a document: nothing is read, sent or removed", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    const r = await processMinutes(input);
    expect(r.ok).toBe(false);
    expect(rpc).toHaveBeenCalledWith("is_fresh_own_upload", {
      p_document_id: DOCUMENT_ID,
      p_name: "minutes.pdf",
    });
    expect(runMinutes).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("refuses when the ownership check itself fails", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const r = await processMinutes(input);
    expect(r.ok).toBe(false);
    expect(runMinutes).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("removes the object after a failed run when it is still an unclaimed upload of the caller's", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    runMinutes.mockResolvedValue({
      ok: false,
      error: { code: "unknown", message: "failed" },
    });
    const r = await processMinutes(input);
    expect(r.ok).toBe(false);
    expect(runMinutes).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith([`${DOCUMENT_ID}/minutes.pdf`]);
  });

  it("keeps the object when a document claimed its id while the run was going", async () => {
    rpc
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: false, error: null });
    runMinutes.mockResolvedValue({
      ok: false,
      error: { code: "unknown", message: "failed" },
    });
    await processMinutes(input);
    expect(remove).not.toHaveBeenCalled();
  });

  it("leaves the object alone after a successful run", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    runMinutes.mockResolvedValue({ ok: true, data: { minutesId: "m" } });
    const r = await processMinutes(input);
    expect(r.ok).toBe(true);
    expect(remove).not.toHaveBeenCalled();
  });
});
