import { beforeEach, describe, expect, it, vi } from "vitest";

const MINUTES_ID = "11111111-1111-4111-8111-111111111111";
const COMMITTEE_ID = "22222222-2222-4222-8222-222222222222";

const allowed = vi.fn<(access: unknown, capability: string) => boolean>(
  () => true,
);
const remove = vi.fn<(paths: string[]) => Promise<{ error: unknown }>>(
  async () => ({ error: null }),
);
const rpcSingle = vi.fn();
const rpc = vi.fn<
  (name: string, args: unknown) => { single: typeof rpcSingle }
>(() => ({ single: rpcSingle }));
const maybeSingle = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/permissions", () => ({
  can: (access: unknown, capability: string) => allowed(access, capability),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle }) }),
    }),
    rpc,
    storage: { from: () => ({ remove }) },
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
vi.mock("@/server/minutes/run", () => ({ runMinutes: vi.fn() }));

import { removeMinutes } from "./minutes";

describe("removeMinutes", () => {
  beforeEach(() => {
    allowed.mockReset().mockReturnValue(true);
    remove.mockClear().mockResolvedValue({ error: null });
    rpc.mockClear();
    rpcSingle.mockReset();
    maybeSingle.mockReset().mockResolvedValue({
      data: { committee_id: COMMITTEE_ID },
    });
  });

  it("asks for the Leadership capability and does nothing without it", async () => {
    allowed.mockReturnValue(false);
    const r = await removeMinutes({ minutesId: MINUTES_ID });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.code).toBe("forbidden");
    expect(allowed).toHaveBeenCalledWith(expect.anything(), "edit_any_record");
    expect(rpc).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("rejects an id that is not a UUID", async () => {
    const r = await removeMinutes({ minutesId: "nope" });
    expect(r.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("removes the minutes, then their stored file", async () => {
    rpcSingle.mockResolvedValue({
      data: { storage_path: "doc/minutes.pdf" },
      error: null,
    });
    const r = await removeMinutes({ minutesId: MINUTES_ID });
    expect(rpc).toHaveBeenCalledWith("remove_minutes", {
      p_minutes_id: MINUTES_ID,
    });
    expect(remove).toHaveBeenCalledWith(["doc/minutes.pdf"]);
    expect(r).toEqual({
      ok: true,
      data: { committeeId: COMMITTEE_ID, fileRemoved: true },
    });
  });

  it("has no file to remove for pasted-text minutes", async () => {
    rpcSingle.mockResolvedValue({ data: { storage_path: null }, error: null });
    const r = await removeMinutes({ minutesId: MINUTES_ID });
    expect(remove).not.toHaveBeenCalled();
    expect(r.ok && r.data.fileRemoved).toBe(true);
  });

  it("keeps the stored file when the database refuses", async () => {
    rpcSingle.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "no" },
    });
    const r = await removeMinutes({ minutesId: MINUTES_ID });
    expect(r.ok).toBe(false);
    expect(remove).not.toHaveBeenCalled();
  });

  it("says so when the file could not be deleted after the minutes were removed", async () => {
    rpcSingle.mockResolvedValue({
      data: { storage_path: "doc/minutes.pdf" },
      error: null,
    });
    remove.mockResolvedValue({ error: { message: "storage down" } });
    const r = await removeMinutes({ minutesId: MINUTES_ID });
    expect(r.ok && r.data.fileRemoved).toBe(false);
  });

  it("reports minutes that cannot be seen as not found", async () => {
    maybeSingle.mockResolvedValue({ data: null });
    const r = await removeMinutes({ minutesId: MINUTES_ID });
    expect(!r.ok && r.error.code).toBe("not_found");
    expect(rpc).not.toHaveBeenCalled();
  });
});
