import { describe, expect, it } from "vitest";
import type { AuditEntry } from "./changelog";
import {
  DEFAULT_FINANCE_COLUMNS,
  describeFinanceChanges,
  financeColumnsParam,
  parseFinanceColumns,
} from "./finance";

const entry = (over: Partial<AuditEntry>): AuditEntry => ({
  id: 1,
  occurredAt: "2026-11-05T12:00:00Z",
  actorName: "Pat Lee",
  tableName: "finance_requests",
  rowId: "r",
  action: "update",
  field: null,
  oldValue: null,
  newValue: null,
  oldDisplay: null,
  newDisplay: null,
  ...over,
});

describe("finance changelog wording", () => {
  it("reads amounts, statuses and actions in plain language", () => {
    const lines = describeFinanceChanges([
      entry({
        field: "requested_amount_cents",
        oldDisplay: "$100.00",
        newDisplay: "$250.50",
      }),
      entry({
        id: 2,
        field: "status_id",
        oldDisplay: "Requested",
        newDisplay: "Approved",
      }),
      entry({
        id: 3,
        tableName: "finance_actions",
        action: "insert",
        newDisplay: "Sent the invoice",
      }),
      entry({ id: 4, field: "due_date", newDisplay: "2026-12-01" }),
      entry({
        id: 5,
        tableName: "record_links",
        action: "insert",
        newValue: { linked_type: "document" },
        newDisplay: "Invoice",
      }),
      entry({ id: 6, action: "insert", actorName: null }),
    ]).map((l) => `${l.actor} ${l.change}`);
    expect(lines).toEqual([
      "Pat Lee changed requested amount from $100.00 to $250.50",
      "Pat Lee changed status from Requested to Approved",
      "Pat Lee logged an action: “Sent the invoice”",
      "Pat Lee set due date to Dec 1, 2026",
      "Pat Lee added the document “Invoice”",
      "The system created the request",
    ]);
  });
});

describe("finance columns", () => {
  it("defaults, keeps the title, and drops unknown ids", () => {
    expect(parseFinanceColumns({})).toEqual(DEFAULT_FINANCE_COLUMNS);
    expect(parseFinanceColumns({ cols: "po,nope" })).toEqual(["title", "po"]);
    expect(financeColumnsParam(DEFAULT_FINANCE_COLUMNS)).toBeNull();
    expect(financeColumnsParam(["po"])).toBe("title,po");
  });
});
