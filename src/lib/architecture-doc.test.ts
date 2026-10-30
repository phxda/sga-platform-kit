// @vitest-environment node
//
// Task 1.1 "Done when" checks for ARCHITECTURE.md. The spec fields, guiding questions
// and decision IDs are parsed from plan/SPEC.md and plan/DECISIONS.md, so the checks
// follow those files rather than a copy of them. Column references are checked against
// supabase/schema-design.sql plus any migrations.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

const architecture = read("ARCHITECTURE.md");
const spec = read("plan/SPEC.md");
const decisions = read("plan/DECISIONS.md");

// ---------------------------------------------------------------------------------
// Schema: table columns, view definitions and functions from the design and migrations
// ---------------------------------------------------------------------------------

function schemaSources(): string[] {
  const sources = [read("supabase/schema-design.sql")];
  const migrations = join(root, "supabase/migrations");
  if (existsSync(migrations)) {
    for (const file of readdirSync(migrations).sort()) {
      if (file.endsWith(".sql"))
        sources.push(read(join("supabase/migrations", file)));
    }
  }
  return sources;
}

const NOT_COLUMNS = new Set([
  "constraint",
  "check",
  "unique",
  "primary",
  "foreign",
  "exclude",
]);

function parseSchema() {
  const columns = new Map<string, Set<string>>();
  const views = new Map<string, string>();
  const functions = new Set<string>();
  const addColumn = (table: string, column: string) => {
    if (!columns.has(table)) columns.set(table, new Set());
    columns.get(table)!.add(column);
  };

  for (const sql of schemaSources()) {
    for (const m of sql.matchAll(
      /create table (?:if not exists )?public\.(\w+)\s*\(([\s\S]*?)\n\);/g,
    )) {
      const [, table, body] = m;
      columns.set(table, columns.get(table) ?? new Set());
      for (const line of body.split("\n")) {
        const col = line.match(/^\s{2}([a-z_][a-z0-9_]*)\s+[a-z]/);
        if (col && !NOT_COLUMNS.has(col[1])) addColumn(table, col[1]);
      }
    }
    for (const m of sql.matchAll(
      /alter table (?:only )?public\.(\w+)\s+add column (?:if not exists )?(\w+)/g,
    )) {
      addColumn(m[1], m[2]);
    }
    for (const m of sql.matchAll(
      /create (?:or replace )?view public\.(\w+)([\s\S]*?);\s*\n/g,
    )) {
      views.set(m[1], m[2]);
    }
    for (const m of sql.matchAll(
      /create (?:or replace )?function (\w+\.\w+)\s*\(/g,
    )) {
      functions.add(m[1]);
    }
  }
  return { columns, views, functions };
}

const schema = parseSchema();

function relationExists(name: string) {
  return schema.columns.has(name) || schema.views.has(name);
}

/** `table.column` exists as a table column, or as a word in the view's definition. */
function columnExists(relation: string, column: string) {
  if (schema.columns.has(relation))
    return schema.columns.get(relation)!.has(column);
  const view = schema.views.get(relation);
  return view !== undefined && new RegExp(`\\b${column}\\b`).test(view);
}

// ---------------------------------------------------------------------------------
// Markdown helpers
// ---------------------------------------------------------------------------------

/** Lines after an exact heading line, up to the next heading of any level. */
function sectionAfterHeading(
  markdown: string,
  heading: string,
): string | undefined {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,6} /.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n");
}

/** Text from an exact heading line to the next heading of the same or higher level. */
function chapter(markdown: string, heading: string): string {
  const level = heading.match(/^#+/)![0].length;
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.startsWith(heading));
  if (start === -1)
    throw new Error(`No heading "${heading}" in ARCHITECTURE.md`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) =>
    new RegExp(`^#{1,${level}} `).test(line),
  );
  return (end === -1 ? rest : rest.slice(0, end)).join("\n");
}

function tableRows(markdown: string): string[][] {
  return markdown
    .split("\n")
    .filter(
      (line) =>
        line.trim().startsWith("|") && !/^\|[\s:|-]+\|$/.test(line.trim()),
    )
    .map((line) =>
      line
        .trim()
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((cell) => cell.trim()),
    )
    .slice(1); // drop the header row
}

const columnRefs = (text: string) =>
  [...text.matchAll(/`([a-z_]+)\.([a-z_]+)`/g)].map(([, relation, column]) => ({
    relation,
    column,
  }));

// ---------------------------------------------------------------------------------
// SPEC.md parsing
// ---------------------------------------------------------------------------------

/** The bullet list that follows a SPEC.md line containing `marker`, up to the blank line after it. */
function specBullets(marker: string): string[] {
  const lines = spec.split("\n");
  const start = lines.findIndex((line) => line.includes(marker));
  if (start === -1) throw new Error(`No "${marker}" in SPEC.md`);
  const bullets: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") {
      if (bullets.length > 0) break;
      continue;
    }
    const bullet = line.match(/^\s*\* (.+)$/);
    if (bullet) bullets.push(bullet[1].trim());
  }
  return bullets;
}

/** "Lead (could be ...)\*" -> "Lead"; group labels ending in ":" are dropped. */
function specFieldName(bullet: string): string | undefined {
  const text = bullet.replace(/\\([*!])/g, "").trim();
  if (text.endsWith(":")) return undefined;
  return text
    .replace(/([a-z])Internal\b.*$/, "$1")
    .replace(/[(:].*$/, "")
    .replace(/\.$/, "")
    .trim();
}

const SPEC_SECTIONS = [
  {
    name: "Initiative",
    marker: "**Required Fields (SMART Goals)**",
    heading: "#### Initiative fields",
  },
  {
    name: "Communication",
    marker: "**Record Fields**",
    heading: "#### Communication fields",
  },
  {
    name: "Contact",
    marker: "**Contact Page Title**",
    heading: "#### Contact fields",
  },
];

// ---------------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------------

describe("ARCHITECTURE.md: spec field mapping", () => {
  it("parses the schema", () => {
    expect(schema.columns.size).toBeGreaterThan(30);
    expect(schema.columns.get("initiatives")).toContain("target_date");
  });

  for (const section of SPEC_SECTIONS) {
    describe(`${section.name} section`, () => {
      const fields = specBullets(section.marker)
        .map(specFieldName)
        .filter((field): field is string => Boolean(field));
      const mapping = sectionAfterHeading(architecture, section.heading);
      const rows = mapping ? tableRows(mapping) : [];

      it("finds the spec fields and the mapping table", () => {
        expect(fields.length).toBeGreaterThanOrEqual(10);
        expect(
          mapping,
          `"${section.heading}" in ARCHITECTURE.md`,
        ).toBeDefined();
        expect(rows.length).toBeGreaterThanOrEqual(fields.length);
      });

      it.each(fields)("maps %s to existing columns", (field) => {
        const row = rows.find(([first]) => first.startsWith(field));
        expect(
          row,
          `a row for "${field}" under ${section.heading}`,
        ).toBeDefined();
        const refs = columnRefs(row![1] ?? "");
        expect(
          refs.length,
          `a \`table.column\` for "${field}"`,
        ).toBeGreaterThan(0);
        for (const { relation, column } of refs) {
          expect(columnExists(relation, column), `${relation}.${column}`).toBe(
            true,
          );
        }
      });
    });
  }

  it("names only columns that exist, everywhere in the document", () => {
    const missing = columnRefs(architecture)
      .filter(({ relation }) => relationExists(relation))
      .filter(({ relation, column }) => !columnExists(relation, column))
      .map(({ relation, column }) => `${relation}.${column}`);
    expect(missing).toEqual([]);
  });

  it("documents every table and every column in section 3.3", () => {
    const tables = chapter(architecture, "### 3.3");
    const undocumented: string[] = [];
    for (const [table, cols] of schema.columns) {
      const block = sectionAfterTableName(tables, table);
      if (block === undefined) {
        undocumented.push(table);
        continue;
      }
      for (const column of cols) {
        if (!block.includes(`\`${column}\``))
          undocumented.push(`${table}.${column}`);
      }
    }
    expect(undocumented).toEqual([]);
  });
});

/** The text under a "**`table`**" lead-in, up to the next lead-in or heading. */
function sectionAfterTableName(
  markdown: string,
  table: string,
): string | undefined {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`**\`${table}\`**`));
  if (start === -1) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(
    (line) => /^\*\*`[a-z_]+`\*\*/.test(line) || /^#{1,6} /.test(line),
  );
  return [lines[start], ...(end === -1 ? rest : rest.slice(0, end))].join("\n");
}

describe("ARCHITECTURE.md: the five guiding questions", () => {
  const questions = specBullets("**Guiding Questions:**");
  const section15 = chapter(architecture, "## 15.");

  it("finds five questions in SPEC.md", () => {
    expect(questions).toHaveLength(5);
  });

  it.each(questions)(
    "answers %s with a SQL query over the schema",
    (question) => {
      const body = sectionAfterHeading(section15, `### ${question}`);
      expect(body, `a "### ${question}" heading in section 15`).toBeDefined();
      const sql = [...body!.matchAll(/```sql\n([\s\S]*?)```/g)]
        .map(([, code]) => code)
        .join("\n");
      expect(sql).toMatch(/\bselect\b[\s\S]*\bfrom\b/i);

      const relations = [...sql.matchAll(/\bpublic\.(\w+)/g)].map(
        ([, name]) => name,
      );
      expect(relations.length).toBeGreaterThan(0);
      for (const relation of relations) {
        expect(relationExists(relation), `public.${relation}`).toBe(true);
      }
      for (const [, fn] of sql.matchAll(/\b(private\.\w+)\s*\(/g)) {
        expect(schema.functions.has(fn), fn).toBe(true);
      }
    },
  );
});

describe("ARCHITECTURE.md: decisions", () => {
  const ids = [...decisions.matchAll(/^## (D\d+)\./gm)].map(([, id]) => id);
  const trace = chapter(architecture, "## 16.");
  // Sections 1 to 15, so neither the contents list nor the trace table counts as a citation.
  const body = architecture.slice(
    architecture.indexOf("## 1. System overview"),
    architecture.indexOf("## 16."),
  );

  it("finds D1 to D11 in DECISIONS.md", () => {
    expect(ids).toEqual(Array.from({ length: 11 }, (_, i) => `D${i + 1}`));
  });

  it.each(ids)("traces %s and cites it where it applies", (id) => {
    const row = tableRows(trace).find(([first]) => first === id);
    expect(row, `a row for ${id} in section 16`).toBeDefined();
    expect(row![2].length, `where ${id} lands`).toBeGreaterThan(20);
    expect(body, `${id} cited outside section 16`).toMatch(
      new RegExp(`\\b${id}\\b`),
    );
  });
});
