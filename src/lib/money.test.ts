import { describe, expect, it } from "vitest";
import {
  centsToInputValue,
  formatCents,
  MAX_CENTS,
  parseDollarsToCents,
} from "./money";

describe("parseDollarsToCents", () => {
  it.each([
    ["1,250.50", 125050],
    ["$1,250.50", 125050],
    ["$ 12", 1200],
    ["1250", 125000],
    ["1250.5", 125050],
    [".75", 75],
    ["0", 0],
    ["0.07", 7],
    ["  19.99 ", 1999],
    ["1,000", 100000],
    ["21,474,836.47", MAX_CENTS],
  ])("reads %s as %i cents", (text, cents) => {
    expect(parseDollarsToCents(text)).toBe(cents);
  });

  it.each([
    "",
    "   ",
    "$",
    ".",
    "abc",
    "-5",
    "12.345",
    "1,25",
    "1,2500",
    ",100",
    "12.",
    "1e3",
    "21,474,836.48",
    "99999999999999999999",
  ])("rejects %j", (text) => {
    expect(parseDollarsToCents(text)).toBeNull();
  });
});

describe("formatCents", () => {
  it("formats dollars with separators and two decimals", () => {
    expect(formatCents(125050)).toBe("$1,250.50");
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(5)).toBe("$0.05");
    expect(formatCents(100)).toBe("$1.00");
    expect(formatCents(123456789)).toBe("$1,234,567.89");
  });

  it("round-trips with the parser", () => {
    for (const cents of [0, 1, 99, 100, 125050, MAX_CENTS])
      expect(parseDollarsToCents(formatCents(cents))).toBe(cents);
  });
});

describe("centsToInputValue", () => {
  it("gives a plain editable amount", () => {
    expect(centsToInputValue(125050)).toBe("1250.50");
    expect(centsToInputValue(5)).toBe("0.05");
    expect(centsToInputValue(0)).toBe("0.00");
  });
});
