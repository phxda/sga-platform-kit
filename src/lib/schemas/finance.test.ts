import { describe, expect, it } from "vitest";
import {
  addFinanceActionSchema,
  changeFinanceStatusSchema,
  createFinanceRequestSchema,
  editFinanceRequestSchema,
  parseFinanceListParams,
} from "./finance";

const id = "11111111-1111-4111-8111-111111111111";
const valid = {
  title: "  Spring formal  ",
  description: "Venue deposit",
  requestedAmount: "1,250.50",
};

describe("createFinanceRequestSchema", () => {
  it("trims, converts dollars to cents and nulls blank optionals", () => {
    const r = createFinanceRequestSchema.parse({
      ...valid,
      poInvoiceNumber: "",
      dueDate: "",
      rsoName: " ",
      rsoEmail: "",
      sgaContactMemberId: "",
    });
    expect(r.title).toBe("Spring formal");
    expect(r.requestedAmount).toBe(125050);
    expect(r.poInvoiceNumber).toBeNull();
    expect(r.dueDate).toBeNull();
    expect(r.rsoName).toBeNull();
    expect(r.rsoEmail).toBeNull();
    expect(r.sgaContactMemberId).toBeNull();
  });

  it("accepts a number of dollars", () => {
    expect(
      createFinanceRequestSchema.parse({ ...valid, requestedAmount: 20 })
        .requestedAmount,
    ).toBe(2000);
  });

  it.each([
    ["title", { title: " " }],
    ["description", { description: "" }],
    ["requestedAmount", { requestedAmount: "twelve" }],
    ["requestedAmount", { requestedAmount: "-5" }],
    ["requestedAmount", { requestedAmount: "" }],
    ["rsoEmail", { rsoEmail: "not-an-email" }],
    ["dueDate", { dueDate: "11/05/2026" }],
    ["sgaContactMemberId", { sgaContactMemberId: "nope" }],
  ])("rejects a bad %s", (field, bad) => {
    const r = createFinanceRequestSchema.safeParse({ ...valid, ...bad });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.path[0]).toBe(field);
  });
});

describe("editFinanceRequestSchema", () => {
  it("leaves absent fields undefined and clears with null or blank", () => {
    const r = editFinanceRequestSchema.parse({
      id,
      approvedAmount: "",
      dueDate: null,
    });
    expect(r.title).toBeUndefined();
    expect(r.requestedAmount).toBeUndefined();
    expect(r.approvedAmount).toBeNull();
    expect(r.dueDate).toBeNull();
  });

  it("converts approved amounts to cents", () => {
    expect(
      editFinanceRequestSchema.parse({ id, approvedAmount: "$900" })
        .approvedAmount,
    ).toBe(90000);
  });

  it("rejects a malformed amount", () => {
    expect(
      editFinanceRequestSchema.safeParse({ id, requestedAmount: "1.234" })
        .success,
    ).toBe(false);
  });
});

describe("finance actions", () => {
  it("needs a note", () => {
    expect(
      addFinanceActionSchema.safeParse({ financeRequestId: id, note: " " })
        .success,
    ).toBe(false);
  });

  it("a plain action has no status", () => {
    const r = addFinanceActionSchema.parse({
      financeRequestId: id,
      note: "Called RSO",
    });
    expect(r.statusId).toBeNull();
  });

  it("a status change requires a status", () => {
    expect(
      changeFinanceStatusSchema.safeParse({ financeRequestId: id, note: "ok" })
        .success,
    ).toBe(false);
    expect(
      changeFinanceStatusSchema.parse({
        financeRequestId: id,
        note: "Approved at meeting",
        statusId: id,
        approvedAmount: "500",
      }).approvedAmount,
    ).toBe(50000);
  });
});

describe("parseFinanceListParams", () => {
  it("reads filters from the address", () => {
    const q = parseFinanceListParams({
      q: "formal",
      status: `${id},${id}`,
      overdue: "1",
      min: "100",
      max: "2,000.00",
      page: "3",
    });
    expect(q).toMatchObject({
      q: "formal",
      statusIds: [id, id],
      overdue: true,
      minAmount: 10000,
      maxAmount: 200000,
      page: 3,
    });
  });

  it("drops bad values instead of failing", () => {
    const q = parseFinanceListParams({
      min: "abc",
      status: "x",
      page: "-2",
      q: "ok",
    });
    expect(q.minAmount).toBeNull();
    expect(q.statusIds).toEqual([]);
    expect(q.page).toBe(1);
    expect(q.q).toBe("ok");
  });
});
