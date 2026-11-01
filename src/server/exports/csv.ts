// CSV writing for every export (task 7.3, ARCHITECTURE.md 13). Pure: no server imports, so
// the same code runs in the route handlers and in tests.
//
// - Cells are quoted when they hold a comma, quote, CR or LF; quotes are doubled.
// - Formula injection: a text cell that starts with = + - @ tab or CR would be run as a
//   formula by Excel and Sheets, so it is prefixed with an apostrophe. Numbers, booleans and
//   dates the code produced are never prefixed. `unprotectCell` undoes this for the importer.
// - UTF-8 byte order mark first, so Excel opens accents correctly.
// - Rows end in CRLF (RFC 4180).
// - An empty string is written as "" and a missing value as nothing, so a re-import can tell
//   them apart (COPY ... CSV reads an unquoted empty field as NULL).

export const CSV_BOM = "﻿";

export type CsvValue = string | number | boolean | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;

/** Text safe to open in a spreadsheet: a leading formula character gets an apostrophe. */
export function protectCell(text: string): string {
  return FORMULA_START.test(text) ? `'${text}` : text;
}

/** The reverse of `protectCell`, for the importer. */
export function unprotectCell(text: string): string {
  return /^'[=+\-@\t\r]/.test(text) ? text.slice(1) : text;
}

export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number")
    return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "true" : "false";
  const text = protectCell(value);
  if (text === "") return '""';
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function csvRow(values: readonly CsvValue[]): string {
  return `${values.map(csvCell).join(",")}\r\n`;
}

/** The whole file: header row, then rows, with the byte order mark. */
export function toCsv(
  headers: readonly string[],
  rows: readonly (readonly CsvValue[])[],
  options: { bom?: boolean } = {},
): string {
  return (
    (options.bom === false ? "" : CSV_BOM) +
    csvRow(headers) +
    rows.map(csvRow).join("")
  );
}

/** A file name safe in a Content-Disposition header: letters, digits, dot, dash, underscore. */
export function safeFileName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "export";
}

export function downloadHeaders(
  fileName: string,
  contentType: string,
): HeadersInit {
  return {
    "Content-Type": contentType,
    "Content-Disposition": `attachment; filename="${safeFileName(fileName)}"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
}

export function csvResponse(
  fileName: string,
  headers: readonly string[],
  rows: readonly (readonly CsvValue[])[],
): Response {
  return new Response(toCsv(headers, rows), {
    headers: downloadHeaders(fileName, "text/csv; charset=utf-8"),
  });
}
