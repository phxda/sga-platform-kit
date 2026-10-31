import { describe, expect, it } from "vitest";
import {
  formatBytes,
  previewKind,
  resolveMimeType,
  storedFileProblem,
  safeFileName,
} from "./documents";

describe("resolveMimeType", () => {
  it("keeps an allowed type the browser reports", () => {
    expect(resolveMimeType("a.pdf", "application/pdf")).toBe("application/pdf");
  });
  it("falls back to the extension when the browser reports nothing", () => {
    expect(resolveMimeType("Budget.XLSX", "")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });
  it("refuses types outside the list", () => {
    expect(resolveMimeType("run.exe", "application/x-msdownload")).toBeNull();
    expect(resolveMimeType("logo.svg", "image/svg+xml")).toBeNull();
  });
});

describe("safeFileName", () => {
  it("keeps storage-safe characters only", () => {
    expect(safeFileName("Senate minutes (final) é.pdf")).toBe(
      "Senate_minutes_final_e.pdf",
    );
  });
  it("drops any directory part and never returns an empty name", () => {
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("???")).toBe("file");
    expect(safeFileName("")).toBe("file");
  });
});

describe("formatBytes and previewKind", () => {
  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });
  it("previews PDFs and common images only", () => {
    expect(previewKind("application/pdf")).toBe("pdf");
    expect(previewKind("image/png")).toBe("image");
    expect(previewKind("image/heic")).toBeNull();
    expect(previewKind("text/plain")).toBeNull();
    expect(previewKind(null)).toBeNull();
  });
});

describe("storedFileProblem", () => {
  it("flags a size over the limit and a type off the list", () => {
    expect(storedFileProblem(30 * 1024 * 1024, "application/pdf", 25)).toMatch(
      /up to 25 MB/,
    );
    expect(storedFileProblem(10, "application/zip", 25)).toMatch(
      /isn't supported/,
    );
    expect(storedFileProblem(10, "text/plain; charset=utf-8", 25)).toBeNull();
    expect(storedFileProblem(10, null, 25)).toBeNull();
  });
});
