import { describe, expect, it } from "vitest";
import {
  CSV_BOM,
  csvCell,
  protectCell,
  safeFileName,
  toCsv,
  unprotectCell,
} from "./csv";

describe("csv", () => {
  it("quotes commas, quotes and line breaks, and doubles quotes", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
    expect(csvCell("plain")).toBe("plain");
  });

  it("tells an empty string from a missing value", () => {
    expect(csvCell("")).toBe('""');
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("writes numbers and booleans as they are", () => {
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell(0)).toBe("0");
    expect(csvCell(true)).toBe("true");
  });

  it.each(["=SUM(A1)", "+1 410", "-2+3", "@cmd", "\tTab", "\rCR"])(
    "prefixes the formula cell %j",
    (text) => {
      expect(protectCell(text).startsWith("'")).toBe(true);
      expect(csvCell(text).replace(/^"/, "").startsWith("'")).toBe(true);
      expect(unprotectCell(protectCell(text))).toBe(text);
    },
  );

  it("leaves ordinary text alone, including an apostrophe", () => {
    expect(protectCell("O'Brien")).toBe("O'Brien");
    expect(unprotectCell("'hello")).toBe("'hello");
  });

  it("starts with a byte order mark and ends rows in CRLF", () => {
    const out = toCsv(["a", "b"], [[1, "x,y"]]);
    expect(out.startsWith(CSV_BOM)).toBe(true);
    expect(out).toBe(`${CSV_BOM}a,b\r\n1,"x,y"\r\n`);
    expect(toCsv(["a"], [], { bom: false })).toBe("a\r\n");
  });

  it("builds safe file names", () => {
    expect(safeFileName('a/b "c".csv')).toBe("a-b-c-.csv");
    expect(safeFileName("../../")).toBe("..-..");
    expect(safeFileName("")).toBe("export");
  });
});
