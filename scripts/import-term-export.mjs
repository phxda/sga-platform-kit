#!/usr/bin/env node
// Re-imports an end-of-term export (task 7.3) into a blank database: the check that the
// package really holds everything, and the way a future SGA restores it.
//
//   node scripts/import-term-export.mjs <export.zip> --db <database> [--container <name>] [--replace]
//
// It reads the ZIP's manifest, then loads each table's CSV in the manifest's order (parents
// before children) with COPY, as the postgres user with session_replication_role = replica,
// so triggers do not run and every id, ref and timestamp is kept. Formula-protection
// apostrophes are removed. Members return as "invited" (no account is exported). Ref sequences are moved past the highest imported ref. The
// database must already have the schema (the migrations). Tables that hold rows (a seed's
// catalog) are refused unless --replace is given, which empties them first. Documents'
// files are not loaded here: they are in the ZIP's documents/ folder for a person to
// re-upload. No network is used: SQL goes to psql inside the local Supabase container.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";

const NAME = /^[a-z][a-z0-9_]*$/;
const SEQUENCES = [
  ["initiatives", "initiative_ref_seq"],
  ["communications", "communication_ref_seq"],
  ["decisions", "decision_ref_seq"],
  ["contacts", "contact_ref_seq"],
  ["departments", "department_ref_seq"],
  ["tasks", "task_ref_seq"],
  ["finance_requests", "finance_request_ref_seq"],
];

// Members come back without a sign-in account (the export leaves the link out), and a member
// who is "active" must have one, so they return as "invited": Leadership re-invites them.
const STAGED = {
  members: {
    status:
      "case when status = 'active' then 'invited'::public.member_status else status end",
  },
};

/** Parses CSV text. A cell is null when it is empty and unquoted, "" when quoted and empty. */
export function parseCsv(text) {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  let inQuotes = false;
  let any = false;
  const endCell = () => {
    row.push(!quoted && cell === "" ? null : cell);
    cell = "";
    quoted = false;
    any = false;
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
      quoted = true;
      any = true;
    } else if (ch === ",") {
      endCell();
      any = true;
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      endCell();
      rows.push(row);
      row = [];
    } else {
      cell += ch;
      any = true;
    }
  }
  if (any || cell !== "" || row.length) {
    endCell();
    rows.push(row);
  }
  return rows;
}

/** Removes the apostrophe the export put in front of a cell that starts like a formula. */
export function unprotect(cell) {
  return cell !== null && /^'[=+\-@\t\r]/.test(cell) ? cell.slice(1) : cell;
}

function copyCsv(rows) {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const v = unprotect(c);
          if (v === null) return "";
          if (v === "") return '""';
          return /[",\r\n\\]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
        })
        .join(","),
    )
    .join("\n");
}

function psql(container, db, sql) {
  const result = spawnSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-U",
      "postgres",
      "-d",
      db,
      "-v",
      "ON_ERROR_STOP=1",
      "-q",
      "-A",
      "-t",
    ],
    { input: sql, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  if (result.status !== 0)
    throw new Error(`psql failed: ${result.stderr || result.stdout}`);
  return result.stdout;
}

/** Imports the ZIP; returns { table: rows } as counted in the database afterwards. */
export function importTermExport({
  zipPath,
  db,
  container = "supabase_db_sga-platform-kit",
  replace = false,
}) {
  if (!NAME.test(db)) throw new Error("--db must be a plain database name");
  const files = unzipSync(new Uint8Array(readFileSync(zipPath)));
  if (!files["manifest.json"]) throw new Error("manifest.json is missing");
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  if (manifest.schemaVersion !== 1)
    throw new Error(`Unsupported schema version ${manifest.schemaVersion}`);
  const tables = manifest.files.filter((f) => !f.derived);
  for (const f of tables)
    if (!NAME.test(f.table)) throw new Error(`Bad table name ${f.table}`);

  // A blank database has no rows in the tables to import (settings always has its one row).
  if (!replace) {
    const counts = psql(
      container,
      db,
      tables
        .filter((f) => f.table !== "settings")
        .map((f) => `select '${f.table}', count(*) from public.${f.table};`)
        .join("\n"),
    )
      .trim()
      .split("\n")
      .filter((l) => !l.endsWith("|0"));
    if (counts.length)
      throw new Error(
        `The database is not blank (${counts.join(", ")}). Use --replace to empty those tables first.`,
      );
  }

  let sql = "begin;\nset session_replication_role = replica;\n";
  if (replace)
    sql += `truncate ${tables
      .filter((f) => f.table !== "settings")
      .map((f) => `public.${f.table}`)
      .join(", ")} cascade;\n`;
  for (const f of tables) {
    const data = files[f.file];
    if (!data) throw new Error(`${f.file} is missing from the ZIP`);
    const [header, ...rows] = parseCsv(strFromU8(data));
    if (rows.length !== f.rows)
      throw new Error(
        `${f.file} has ${rows.length} rows but the manifest says ${f.rows}`,
      );
    if (rows.length === 0) continue;
    for (const c of header)
      if (!NAME.test(c ?? "")) throw new Error(`Bad column name ${c}`);
    const columns = header.join(", ");
    if (f.table === "settings") {
      sql += `create temp table _import_settings on commit drop as select ${columns} from public.settings with no data;\n`;
      sql += `copy _import_settings (${columns}) from stdin with (format csv, null '');\n${copyCsv(rows)}\n\\.\n`;
      sql += `insert into public.settings (${columns}) select ${columns} from _import_settings on conflict (id) do update set ${header
        .filter((c) => c !== "id")
        .map((c) => `${c} = excluded.${c}`)
        .join(", ")};\n`;
    } else if (STAGED[f.table]) {
      const staging = `_import_${f.table}`;
      sql += `create temp table ${staging} on commit drop as select ${columns} from public.${f.table} with no data;\n`;
      sql += `copy ${staging} (${columns}) from stdin with (format csv, null '');\n${copyCsv(rows)}\n\\.\n`;
      sql += `insert into public.${f.table} (${columns}) select ${header
        .map((c) => STAGED[f.table][c] ?? c)
        .join(", ")} from ${staging};\n`;
    } else {
      sql += `copy public.${f.table} (${columns}) from stdin with (format csv, null '');\n${copyCsv(rows)}\n\\.\n`;
    }
  }
  for (const [table, seq] of SEQUENCES) {
    if (!tables.some((f) => f.table === table)) continue;
    sql += `select setval('public.${seq}', greatest(m, 1), m > 0) from (select coalesce(max(substring(ref from '\\d+$')::bigint), 0) as m from public.${table}) x;\n`;
  }
  sql += "commit;\n";
  psql(container, db, sql);

  const out = psql(
    container,
    db,
    tables
      .map((f) => `select '${f.table}', count(*) from public.${f.table};`)
      .join("\n"),
  );
  const counts = {};
  for (const line of out.trim().split("\n")) {
    const [table, n] = line.split("|");
    counts[table] = Number(n);
  }
  return { manifest, counts };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const arg = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const zipPath = args.find((a) => a.endsWith(".zip"));
  const db = arg("--db");
  if (!zipPath || !db) {
    console.error(
      "Usage: node scripts/import-term-export.mjs <export.zip> --db <database> [--container <name>] [--replace]",
    );
    process.exit(2);
  }
  try {
    const { counts } = importTermExport({
      zipPath,
      db,
      container: arg("--container"),
      replace: args.includes("--replace"),
    });
    for (const [table, n] of Object.entries(counts))
      console.log(`${table}\t${n}`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
