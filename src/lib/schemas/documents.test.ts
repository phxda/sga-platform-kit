import { describe, expect, it } from "vitest";
import {
  attachLinkSchema,
  decisionSchema,
  prepareUploadSchema,
} from "./documents";

const to = { type: "initiative", id: "11111111-1111-1111-1111-111111111111" };

describe("attachLinkSchema", () => {
  it("accepts http and https addresses", () => {
    expect(
      attachLinkSchema.safeParse({
        title: " Plan ",
        url: "https://x.edu/a",
        to,
      }).success,
    ).toBe(true);
  });
  it("refuses other schemes and blank titles", () => {
    expect(
      attachLinkSchema.safeParse({ title: "x", url: "javascript:alert(1)", to })
        .success,
    ).toBe(false);
    expect(
      attachLinkSchema.safeParse({ title: " ", url: "https://x.edu", to })
        .success,
    ).toBe(false);
  });
});

describe("prepareUploadSchema", () => {
  it("refuses empty and over-50MB files", () => {
    const base = { fileName: "a.pdf", mimeType: "application/pdf" };
    expect(
      prepareUploadSchema.safeParse({ ...base, sizeBytes: 0 }).success,
    ).toBe(false);
    expect(
      prepareUploadSchema.safeParse({ ...base, sizeBytes: 51 * 1024 * 1024 })
        .success,
    ).toBe(false);
    expect(
      prepareUploadSchema.safeParse({ ...base, sizeBytes: 1000 }).success,
    ).toBe(true);
  });
});

describe("decisionSchema", () => {
  const ok = {
    title: "Fund the shuttle",
    decidedOn: "2026-10-30",
    decidedBy: "Senate vote, 18-3",
    description: "  ",
  };
  it("turns a blank description into null", () => {
    expect(decisionSchema.parse(ok).description).toBeNull();
  });
  it("requires title, date and decided by", () => {
    expect(decisionSchema.safeParse({ ...ok, title: "" }).success).toBe(false);
    expect(decisionSchema.safeParse({ ...ok, decidedOn: "" }).success).toBe(
      false,
    );
    expect(decisionSchema.safeParse({ ...ok, decidedBy: " " }).success).toBe(
      false,
    );
  });
});
