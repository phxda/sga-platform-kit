import { describe, expect, it } from "vitest";
import { parseRecordRef, recordHref } from "@/lib/record-types";
import { linkRecordsSchema, searchRecordsSchema } from "./links";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";

describe("parseRecordRef", () => {
  it("resolves a pasted ID to its type and canonical ref", () => {
    expect(parseRecordRef("COM-0108")).toEqual({
      type: "communication",
      ref: "COM-0108",
    });
    expect(parseRecordRef(" com-108 ")).toEqual({
      type: "communication",
      ref: "COM-0108",
    });
    expect(parseRecordRef("INI42")).toEqual({
      type: "initiative",
      ref: "INI-0042",
    });
    expect(parseRecordRef("DEP-12345")?.ref).toBe("DEP-12345");
  });
  it("ignores text that is not an ID", () => {
    expect(parseRecordRef("dining hours")).toBeNull();
    expect(parseRecordRef("XYZ-0001")).toBeNull();
    expect(parseRecordRef("COM-")).toBeNull();
  });
});

describe("recordHref", () => {
  it("routes by type and gives documents none", () => {
    expect(recordHref("contact", "CON-0001")).toBe("/contacts/CON-0001");
    expect(recordHref("document", null)).toBeNull();
  });
});

describe("linkRecordsSchema", () => {
  it("accepts two different records", () => {
    const r = linkRecordsSchema.safeParse({
      from: { type: "contact", id: A },
      to: { type: "department", id: B },
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.note).toBeNull();
  });
  it("rejects a self link and unknown types", () => {
    expect(
      linkRecordsSchema.safeParse({
        from: { type: "contact", id: A },
        to: { type: "contact", id: A },
      }).success,
    ).toBe(false);
    expect(
      linkRecordsSchema.safeParse({
        from: { type: "member", id: A },
        to: { type: "contact", id: B },
      }).success,
    ).toBe(false);
  });
  it("defaults search types to all", () => {
    const r = searchRecordsSchema.parse({ q: "x" });
    expect(r.types).toEqual([]);
  });
});
