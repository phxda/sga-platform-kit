import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from "fflate";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { csvRow, type CsvValue } from "@/server/exports/csv";

// The end-of-term export (task 7.3, ARCHITECTURE.md 13): a ZIP with one CSV per table of an
// explicit allow-list, the attached documents' files, and a manifest. Nothing outside the
// allow-list is read, so a table added later is not exported until someone decides it should
// be. Personal records that belong to one member (their own settings and drafts) are not on
// the list. The client is the caller's own session, so row security bounds every file.
//
// Tables are listed in dependency order (parents before children), and the files keep every
// id, ref and timestamp, so scripts/import-term-export.mjs can rebuild a blank database.

export const TERM_SCHEMA_VERSION = 1;

type Spec = {
  table: string;
  /** Columns left out: generated ones (search vectors, display name) and the link to a sign-in account. */
  omit?: readonly string[];
  /** Only these columns, for a table exported in part. */
  only?: readonly string[];
  /** jsonb columns holding a list, written as JSON; any other list is a Postgres array. */
  json?: readonly string[];
  order: readonly string[];
};

const ID = ["id"] as const;
const SEARCH = ["search_vector"] as const;

export const TERM_TABLES: readonly Spec[] = [
  {
    table: "settings",
    only: [
      "id",
      "time_zone",
      "overdue_update_days",
      "escalation_delay_days",
      "due_soon_days",
      "finance_stall_days",
      "invitation_expiry_days",
      "max_upload_mb",
    ],
    order: ID,
  },
  { table: "terms", order: ID },
  { table: "committees", omit: SEARCH, order: ID },
  { table: "initiative_statuses", order: ID },
  { table: "outcomes", order: ID },
  { table: "communication_channels", order: ID },
  { table: "communication_statuses", order: ID },
  { table: "categories", order: ID },
  { table: "positions", order: ID },
  { table: "members", omit: [...SEARCH, "user_id", "display_name"], order: ID },
  { table: "member_positions", order: ID },
  { table: "committee_memberships", order: ID },
  { table: "custom_field_defs", json: ["options"], order: ID },
  { table: "departments", omit: SEARCH, order: ID },
  { table: "contacts", omit: SEARCH, order: ID },
  { table: "relationship_owners", order: ID },
  { table: "initiatives", omit: SEARCH, order: ID },
  { table: "initiative_owners", order: ID },
  { table: "progress_updates", order: ID },
  { table: "blockers", order: ID },
  { table: "communications", omit: SEARCH, order: ID },
  {
    table: "communication_participants",
    order: ["communication_id", "member_id"],
  },
  { table: "communication_responses", order: ID },
  { table: "communication_commitments", order: ID },
  { table: "decisions", omit: SEARCH, order: ID },
  // Finance (task 11.4): readable only with finance_access, which the Leadership-only export
  // always has. Statuses first, then requests, then their actions.
  { table: "finance_statuses", order: ID },
  { table: "finance_requests", omit: SEARCH, order: ID },
  { table: "finance_actions", order: ID },
  { table: "documents", omit: SEARCH, order: ID },
  { table: "record_links", order: ID },
  { table: "tasks", order: ID },
  // Minutes (task 12.3): readable by the uploader, the committee and Leadership, so the
  // Leadership-only export holds them all. After documents (their files) and tasks and
  // initiatives (the records suggestions created).
  { table: "meeting_minutes", order: ID },
  { table: "minutes_suggestions", order: ID },
];

/** Tables whose rows carry `custom_fields`, and the prefix of their readable ids. */
const CUSTOM_VALUE_TABLES = [
  ["initiatives", "initiative"],
  ["communications", "communication"],
  ["contacts", "contact"],
  ["departments", "department"],
] as const;

export type TermManifest = {
  schemaVersion: number;
  exportedAt: string;
  format: string;
  files: {
    file: string;
    table: string | null;
    rows: number;
    /** Derived files are for reading; the importer skips them. */
    derived: boolean;
  }[];
  documents: {
    id: string;
    file: string | null;
    bytes: number;
    status: "included" | "missing" | "link";
  }[];
  totals: { tables: number; rows: number; documents: number };
  notes: string[];
};

const PAGE = 1000;

/** A Postgres array literal for a text[] column. */
export function pgArray(items: readonly unknown[]): string {
  return `{${items
    .map((item) =>
      item === null || item === undefined
        ? "NULL"
        : `"${String(item).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`,
    )
    .join(",")}}`;
}

/** A column value as one CSV cell: arrays as Postgres literals, JSON as text. */
export function termCell(value: unknown): CsvValue {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return pgArray(value);
  if (typeof value === "object") return JSON.stringify(value);
  return value as CsvValue;
}

async function fetchAll(
  supabase: SupabaseClient<Database>,
  spec: Spec,
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    // The table name is one of the allow-list's, typed loosely because each differs.
    let query = (supabase as SupabaseClient)
      .from(spec.table)
      .select(spec.only ? spec.only.join(",") : "*");
    for (const column of spec.order) query = query.order(column);
    const { data, error } = await query.range(from, from + PAGE - 1);
    if (error) throw new Error(`${spec.table}: ${error.message}`);
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

function tableCsv(spec: Spec, rows: Record<string, unknown>[]) {
  const omit = new Set(spec.omit ?? []);
  const columns = (
    rows[0] ? Object.keys(rows[0]) : spec.only ? [...spec.only] : []
  ).filter((c) => !omit.has(c));
  return {
    columns,
    text:
      "\uFEFF" +
      csvRow(columns) +
      rows
        .map((r) =>
          csvRow(
            columns.map((c) =>
              spec.json?.includes(c) ? JSON.stringify(r[c]) : termCell(r[c]),
            ),
          ),
        )
        .join(""),
  };
}

/** The custom field values flattened for reading: one row per record and field. */
function customValuesCsv(
  defs: Record<string, unknown>[],
  records: Record<string, { ref: string; custom_fields: unknown }[]>,
) {
  const rows: CsvValue[][] = [];
  for (const [table, entity] of CUSTOM_VALUE_TABLES) {
    for (const record of records[table] ?? []) {
      const values = (record.custom_fields ?? {}) as Record<string, unknown>;
      for (const [key, value] of Object.entries(values)) {
        const def = defs.find((d) => d.entity === entity && d.key === key);
        rows.push([
          entity,
          record.ref,
          key,
          (def?.label as string | undefined) ?? key,
          termCell(value),
        ]);
      }
    }
  }
  return {
    count: rows.length,
    text:
      "\uFEFF" +
      csvRow(["Record type", "Record ID", "Field key", "Field", "Value"]) +
      rows.map(csvRow).join(""),
  };
}

/** The ZIP as a stream of chunks. Reads happen as the stream is pulled. */
export async function* termExportChunks(
  supabase: SupabaseClient<Database>,
  now: Date = new Date(),
): AsyncGenerator<Uint8Array> {
  const pending: Uint8Array[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    pending.push(chunk);
  });
  const drain = function* () {
    while (pending.length) yield pending.shift()!;
  };
  const addText = (name: string, text: string) => {
    const file = new ZipDeflate(name, { level: 6 });
    zip.add(file);
    file.push(strToU8(text), true);
  };

  const manifest: TermManifest = {
    schemaVersion: TERM_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    format:
      "CSV, UTF-8 with a byte order mark. Dates are ISO (YYYY-MM-DD, timestamps in UTC). Text that starts with = + - @ is prefixed with an apostrophe; the importer removes it.",
    files: [],
    documents: [],
    totals: { tables: 0, rows: 0, documents: 0 },
    notes: [
      "Members are exported without their sign-in account link.",
      "Settings are a subset: time zone and reminder, escalation, due-soon, finance stall, invitation and upload limits.",
      "Record IDs (INI-, COM-, DEC-, CON-, DEP-, TSK-, FIN-) are the ref columns.",
      "Meeting minutes and the suggestions made from them are included, and their files are in documents/.",
    ],
  };

  const loaded: Record<string, Record<string, unknown>[]> = {};
  for (const spec of TERM_TABLES) {
    const rows = await fetchAll(supabase, spec);
    loaded[spec.table] = rows;
    const { text } = tableCsv(spec, rows);
    const file = `data/${spec.table}.csv`;
    addText(file, text);
    manifest.files.push({
      file,
      table: spec.table,
      rows: rows.length,
      derived: false,
    });
    yield* drain();
  }

  const values = customValuesCsv(
    loaded.custom_field_defs ?? [],
    loaded as unknown as Record<
      string,
      { ref: string; custom_fields: unknown }[]
    >,
  );
  addText("data/custom_field_values.csv", values.text);
  manifest.files.push({
    file: "data/custom_field_values.csv",
    table: null,
    rows: values.count,
    derived: true,
  });
  yield* drain();

  for (const doc of loaded.documents ?? []) {
    const path = doc.storage_path as string | null;
    const id = doc.id as string;
    if (!path) {
      manifest.documents.push({ id, file: null, bytes: 0, status: "link" });
      continue;
    }
    const { data } = await supabase.storage.from("documents").download(path);
    if (!data) {
      manifest.documents.push({ id, file: null, bytes: 0, status: "missing" });
      continue;
    }
    const bytes = new Uint8Array(await data.arrayBuffer());
    const name = path.split("/").pop() ?? id;
    const file = `documents/${id}/${name.replace(/[^\w.\- ]+/g, "_")}`;
    const entry = new ZipPassThrough(file);
    zip.add(entry);
    entry.push(bytes, true);
    manifest.documents.push({
      id,
      file,
      bytes: bytes.length,
      status: "included",
    });
    yield* drain();
  }

  manifest.totals = {
    tables: manifest.files.filter((f) => !f.derived).length,
    rows: manifest.files
      .filter((f) => !f.derived)
      .reduce((sum, f) => sum + f.rows, 0),
    documents: manifest.documents.filter((d) => d.status === "included").length,
  };
  addText("manifest.json", JSON.stringify(manifest, null, 2));
  zip.end();
  yield* drain();
}

export function termExportStream(
  supabase: SupabaseClient<Database>,
  now?: Date,
): ReadableStream<Uint8Array> {
  const chunks = termExportChunks(supabase, now);
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await chunks.next();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });
}
