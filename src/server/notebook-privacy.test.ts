import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TERM_TABLES } from "@/server/exports/term";

// Personal notebook entries are owner-only by every route: tables, search and exports
// (ARCHITECTURE.md 5 and 13). Row security is tested in pgTAP; this guards the application
// side. Only the notebook's own reads and writes may name the table, so no search, report,
// calendar feed or export (now or later) can read an entry without this test failing and
// someone deciding on purpose.

const SRC = resolve(__dirname, "..");
const ALLOWED = new Set([
  "server/queries/notebook.ts",
  "server/actions/notebook.ts",
  "lib/database.types.ts",
  // Names the table in a comment only.
  "lib/schemas/notebook.ts",
]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("notebook privacy (application side)", () => {
  const sources = files(SRC)
    .map((path) => ({
      path: relative(SRC, path),
      text: readFileSync(path, "utf8"),
    }))
    .filter(
      ({ path }) =>
        !path.endsWith(".test.ts") &&
        !path.endsWith(".test.tsx") &&
        !path.endsWith("test-utils.ts"),
    );

  it("only the notebook's own queries and actions read or write notebook_entries", () => {
    const offenders = sources
      .filter(({ text }) => /notebook_entries/.test(text))
      .map(({ path }) => path)
      .filter((path) => !ALLOWED.has(path));
    expect(offenders).toEqual([]);
  });

  it("no export, search or API route names the notebook at all", () => {
    const routes = sources.filter(
      ({ path }) =>
        path.startsWith("server/exports/") ||
        path.startsWith("app/api/") ||
        path === "server/queries/search.ts" ||
        path === "lib/search.ts" ||
        path === "server/queries/calendar.ts",
    );
    const offenders = routes
      // Comments may say the notebook is never searched; code may not touch it.
      .filter(({ text }) =>
        text
          .split("\n")
          .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
          .some((line) => /notebook/i.test(line)),
      )
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it("the notebook's reads never ask for a personal entry that is not the caller's own", () => {
    const queries = sources.find(
      ({ path }) => path === "server/queries/notebook.ts",
    )!.text;
    // The only list that is not filtered by owner asks for shared entries explicitly.
    expect(queries).toMatch(/\.eq\("visibility", "shared"\)/);
    expect(queries).toMatch(/\.eq\("owner_id", memberId\)/);
  });

  it("the exports are checked: the folder exists and the term allow-list has no notebook table", () => {
    const exportFiles = sources.filter(({ path }) =>
      path.startsWith("server/exports/"),
    );
    expect(exportFiles.length).toBeGreaterThan(5);
    expect(TERM_TABLES.map((t) => t.table).join(" ")).not.toMatch(/notebook/i);
    // Every route under api/export is covered by the scan above.
    expect(
      sources.filter(({ path }) => path.startsWith("app/api/export/")).length,
    ).toBeGreaterThan(4);
  });
});
