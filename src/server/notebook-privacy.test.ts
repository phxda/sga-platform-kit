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

  // Task 11.4 review: the allow-list above is about notebooks only, and nothing finance adds
  // names them. Finance data has its own rule, kept here so it is reviewed in the same place:
  // only these files name the finance tables, and each read is behind hasFinanceAccess() or
  // the Leadership-only term export.
  it("only the finance queries, actions, search, term export and Settings name the finance tables", () => {
    const FINANCE_ALLOWED = new Set([
      "server/queries/finance.ts",
      "server/actions/finance.ts",
      "server/queries/search.ts",
      "server/exports/term.ts",
      "app/(app)/settings/finance/page.tsx",
      "lib/config-lists.ts",
      "lib/schemas/settings.ts",
      "lib/finance.ts",
      "lib/database.types.ts",
    ]);
    const offenders = sources
      .filter(({ text }) =>
        /finance_requests|finance_actions|finance_statuses|search_finance/.test(
          text,
        ),
      )
      .map(({ path }) => path)
      .filter((path) => !FINANCE_ALLOWED.has(path));
    expect(offenders).toEqual([]);
  });

  it("the finance queries and the finance CSV all check finance access first", () => {
    const queries = sources.find(
      ({ path }) => path === "server/queries/finance.ts",
    )!.text;
    const exported = [...queries.matchAll(/export async function (\w+)/g)];
    expect(exported.length).toBeGreaterThan(8);
    for (const [, name] of exported) {
      const start = queries.indexOf(`export async function ${name}`);
      const body = queries.slice(start, start + 600);
      expect(body, `${name} checks finance access`).toMatch(/hasFinanceAccess/);
    }
    const route = sources.find(
      ({ path }) => path === "app/api/export/csv/[kind]/route.ts",
    )!.text;
    expect(route).toMatch(/hasFinanceAccess/);
    expect(
      TERM_TABLES.filter((t) => t.table.startsWith("finance_")),
    ).toHaveLength(3);
  });

  // Task 12.3: meeting minutes are readable by the uploader, the committee and Leadership.
  // Row security enforces that; this keeps the application side to a short, reviewed list.
  it("only the minutes queries, actions, helpers and the term export name the minutes tables", () => {
    const MINUTES_ALLOWED = new Set([
      "server/queries/minutes.ts",
      "server/actions/minutes.ts",
      "server/exports/term.ts",
      "lib/minutes.ts",
      "lib/database.types.ts",
    ]);
    const offenders = sources
      .filter(({ text }) => /meeting_minutes|minutes_suggestions/.test(text))
      .map(({ path }) => path)
      .filter((path) => !MINUTES_ALLOWED.has(path));
    expect(offenders).toEqual([]);
  });

  it("search reaches minutes only through the function that checks the reader", () => {
    const search = sources.find(
      ({ path }) => path === "server/queries/search.ts",
    )!.text;
    expect(search).toMatch(/search_minutes/);
    const migration = readFileSync(
      resolve(
        __dirname,
        "../../supabase/migrations/20261108000043_minutes_settings_search.sql",
      ),
      "utf8",
    );
    expect(migration).toMatch(/where private\.can_read_minutes\(m\.id\)/);
    expect(TERM_TABLES.map((t) => t.table)).toEqual(
      expect.arrayContaining(["meeting_minutes", "minutes_suggestions"]),
    );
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
