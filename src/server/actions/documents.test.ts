import { beforeEach, describe, expect, it, vi } from "vitest";

const remove = vi.fn(async () => ({ error: null }));
let stored: { size: number; mimetype: string } = { size: 0, mimetype: "" };
const insert = vi.fn(async () => ({ error: null }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/queries/documents", () => ({
  getMaxUploadMb: async () => 25,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    storage: {
      from: () => ({
        list: async () => ({
          data: [{ name: "plan.pdf", metadata: stored }],
        }),
        remove,
      }),
    },
    from: () => ({ insert }),
  }),
}));

import { attachUploadedFile } from "./documents";

const input = {
  documentId: "11111111-1111-4111-8111-111111111111",
  fileName: "plan.pdf",
  title: "Plan",
  to: { type: "initiative", id: "22222222-2222-4222-8222-222222222222" },
};

describe("attachUploadedFile re-checks the stored object", () => {
  beforeEach(() => {
    remove.mockClear();
    insert.mockClear();
  });

  it("rejects and deletes a file over the Settings limit, whatever the browser said", async () => {
    stored = { size: 40 * 1024 * 1024, mimetype: "application/pdf" };
    const r = await attachUploadedFile(input);
    expect(r.ok).toBe(false);
    expect(remove).toHaveBeenCalledWith([`${input.documentId}/plan.pdf`]);
    expect(insert).not.toHaveBeenCalled();
  });

  it("rejects and deletes a file whose stored type is not allowed", async () => {
    stored = { size: 1024, mimetype: "application/x-msdownload" };
    const r = await attachUploadedFile(input);
    expect(r.ok).toBe(false);
    expect(remove).toHaveBeenCalledWith([`${input.documentId}/plan.pdf`]);
    expect(insert).not.toHaveBeenCalled();
  });

  it("accepts a file within the limit and type list", async () => {
    stored = { size: 1024, mimetype: "application/pdf" };
    await attachUploadedFile(input).catch(() => undefined);
    expect(insert).toHaveBeenCalled();
  });
});
