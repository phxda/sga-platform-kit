// @vitest-environment node
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  createActiveMember,
  demoEmail,
  ensurePosition,
  signedInClient,
  unique,
} from "../../../e2e/helpers/supabase";
import {
  cleanupE2eData,
  cleanupE2eStorage,
} from "../../../e2e/helpers/cleanup";
import { importTermExport } from "../../../scripts/import-term-export.mjs";
import { termExportChunks, type TermManifest } from "./term";

// Task 7.3, the transition package. Builds the end-of-term ZIP as a real Leadership member
// against the local database, then re-imports it into a blank scratch database (migrations
// applied to a fresh database in the same Postgres container, then dropped) and compares
// record counts with the manifest and the source. Also checks the package never holds a
// personal notebook entry, and that the gate refuses everyone else. No network beyond the
// local Supabase stack and its container.

const CONTAINER = "supabase_db_sga-platform-kit";
const ROOT = resolve(__dirname, "../../..");
const MARKER = `PERSONAL-NOTE-${unique("x")}`;
const SHARED_MARKER = `SHARED-NOTE-${unique("y")}`;

function psql(db: string, sql: string) {
  const result = spawnSync(
    "docker",
    [
      "exec",
      "-i",
      CONTAINER,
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
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  return result.stdout;
}

const STUBS = `
create schema extensions; create extension pg_trgm with schema extensions; create extension pgcrypto with schema extensions;
create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true),''),'anon') $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create schema storage; create table storage.buckets(id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text, metadata jsonb); alter table storage.objects enable row level security;
`;

let leader: Awaited<ReturnType<typeof signedInClient>>;
let senatorClient: Awaited<ReturnType<typeof signedInClient>>;
let zipBytes: Uint8Array;
let files: Record<string, Uint8Array>;
let manifest: TermManifest;
let docId: string;
let initiativeRef: string;
let financeRef: string;
let minutesDocId: string;
let contactId: string;
const MINUTES_TITLE = `E2E term minutes ${unique("m")}`;
const SEASONS = [{ label: 'Fall, "early"', value: "fall" }];
const FINANCE_TITLE = `E2E term finance ${unique("f")}`;
const scratch = `reimport_${unique("t").replace(/\W/g, "")}`.toLowerCase();

beforeAll(async () => {
  const db = admin();
  await ensurePosition("E2E Term Leader", "leadership", { group: "executive" });
  const leadEmail = demoEmail("e2e-term-lead");
  const senEmail = demoEmail("e2e-term-sen");
  const lead = await createActiveMember({
    email: leadEmail,
    fullName: `E2E Term Leader ${unique("m")}`,
    positionName: "E2E Term Leader",
  });
  const sen = await createActiveMember({
    email: senEmail,
    fullName: `E2E Term Senator ${unique("m")}`,
    positionName: "Caucus Senator",
  });
  leader = await signedInClient(lead.userId, leadEmail);
  senatorClient = await signedInClient(sen.userId, senEmail);

  // Notes: a personal one for the fresh Senator and a shared one for the Leader.
  await db.from("notebook_entries").insert([
    {
      owner_id: sen.memberId,
      visibility: "personal",
      title: "mine",
      body: MARKER,
    },
    {
      owner_id: lead.memberId,
      visibility: "shared",
      title: "ours",
      body: SHARED_MARKER,
    },
    {
      owner_id: lead.memberId,
      visibility: "personal",
      title: "mine",
      body: `${MARKER}-lead`,
    },
  ]);

  // An initiative whose summary starts like a formula, and an attached document.
  const [status, category] = await Promise.all([
    db
      .from("initiative_statuses")
      .select("id")
      .eq("label", "In Progress")
      .single(),
    db.from("categories").select("id").eq("label", "Other").single(),
  ]);
  const { data: ini, error: iniError } = await db
    .from("initiatives")
    .insert({
      ref: "",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
      title: `E2E term export ${unique("i")}`,
      description: "Term export fixture",
      originating_member_id: lead.memberId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2026-12-01",
      progress_summary: "=1+1 formula-looking summary",
    })
    .select("ref")
    .single();
  if (iniError) throw iniError;
  initiativeRef = ini!.ref;

  // A finance request with an action (task 11.4): the package carries finance rows too.
  const { data: finStatus, error: finStatusError } = await db
    .from("finance_statuses")
    .select("id")
    .eq("kind", "requested")
    .eq("is_archived", false)
    .limit(1)
    .single();
  if (finStatusError) throw finStatusError;
  const { data: fin, error: finError } = await db
    .from("finance_requests")
    .insert({
      ref: "",
      title: FINANCE_TITLE,
      description: "Term export finance fixture",
      requested_amount_cents: 12345,
      status_id: finStatus.id,
      status_changed_at: new Date().toISOString(),
      sga_contact_member_id: lead.memberId,
      rso_name: "E2E Export Club",
    })
    .select("id, ref")
    .single();
  if (finError) throw finError;
  financeRef = fin.ref;
  const { error: finActionError } = await db.from("finance_actions").insert({
    finance_request_id: fin.id,
    member_id: lead.memberId,
    note: "Logged for the term export",
  });
  if (finActionError) throw finActionError;

  docId = crypto.randomUUID();
  const path = `${docId}/term-note.txt`;
  const up = await db.storage
    .from("documents")
    .upload(
      path,
      new Blob(["term export attachment"], { type: "text/plain" }),
      {
        contentType: "text/plain",
      },
    );
  if (up.error) throw up.error;
  const { error: docError } = await db.from("documents").insert({
    id: docId,
    title: `E2E term document ${unique("d")}`,
    kind: "file",
    storage_path: path,
    mime_type: "text/plain",
    size_bytes: 22,
    uploaded_by: lead.memberId,
  });
  if (docError) throw docError;

  // Minutes (task 12.3): one set from an uploaded file with a suggestion, one pasted.
  const { data: committee, error: committeeError } = await db
    .from("committees")
    .select("id")
    .limit(1)
    .single();
  if (committeeError) throw committeeError;
  minutesDocId = crypto.randomUUID();
  const minutesPath = `${minutesDocId}/term-minutes.txt`;
  const minutesUp = await db.storage
    .from("documents")
    .upload(
      minutesPath,
      new Blob(["term export minutes file"], { type: "text/plain" }),
      { contentType: "text/plain" },
    );
  if (minutesUp.error) throw minutesUp.error;
  const { error: minutesDocError } = await db.from("documents").insert({
    id: minutesDocId,
    title: `${MINUTES_TITLE} file`,
    kind: "file",
    storage_path: minutesPath,
    mime_type: "text/plain",
    size_bytes: 23,
    uploaded_by: lead.memberId,
  });
  if (minutesDocError) throw minutesDocError;
  const { data: minutes, error: minutesError } = await db
    .from("meeting_minutes")
    .insert([
      {
        committee_id: committee.id,
        meeting_date: "2026-10-20",
        title: MINUTES_TITLE,
        document_id: minutesDocId,
        model: "claude-sonnet-5-5",
        uploaded_by: lead.memberId,
      },
      {
        committee_id: committee.id,
        meeting_date: "2026-10-21",
        title: `${MINUTES_TITLE} pasted`,
        pasted_text: "Pasted minutes text",
        model: "claude-sonnet-5-5",
        uploaded_by: lead.memberId,
      },
    ])
    .select("id, title");
  if (minutesError) throw minutesError;
  const { error: suggestionError } = await db
    .from("minutes_suggestions")
    .insert({
      minutes_id: minutes.find((m) => m.title === MINUTES_TITLE)!.id,
      kind: "task",
      title: "Term export suggestion",
    });
  if (suggestionError) throw suggestionError;

  // Custom fields, with and without choices: `options` is JSON, not a Postgres array.
  const { error: fieldError } = await db.from("custom_field_defs").insert([
    {
      entity: "contact",
      key: "e2e_term_text",
      label: "E2E Term text",
      field_type: "short_text",
      options: [],
    },
    {
      entity: "contact",
      key: "e2e_term_season",
      label: "E2E Term season",
      field_type: "single_select",
      options: SEASONS,
    },
  ]);
  if (fieldError) throw fieldError;

  const { data: contact, error: contactError } = await db
    .from("contacts")
    .insert({ ref: "", full_name: `E2E ${unique("Term contact")}` })
    .select("id")
    .single();
  if (contactError) throw contactError;
  contactId = contact.id;
  const { error: taskError } = await db.from("tasks").insert({
    ref: "",
    title: "E2E term export contact task",
    owner_id: lead.memberId,
    due_date: "2035-12-15",
    contact_id: contactId,
  });
  if (taskError) throw taskError;

  const chunks: Uint8Array[] = [];
  for await (const chunk of termExportChunks(leader)) chunks.push(chunk);
  zipBytes = Buffer.concat(chunks);
  files = unzipSync(zipBytes);
  manifest = JSON.parse(strFromU8(files["manifest.json"]!));
}, 120_000);

afterAll(async () => {
  try {
    psql("postgres", `drop database if exists ${scratch}`);
  } catch {
    // Nothing was created.
  }
  await cleanupE2eStorage();
  cleanupE2eData();
}, 120_000);

describe("end-of-term export", () => {
  it("has a manifest naming every file, row counts, schema version and date", () => {
    expect(manifest.schemaVersion).toBe(1);
    expect(new Date(manifest.exportedAt).getTime()).toBeGreaterThan(0);
    for (const file of manifest.files) expect(files[file.file]).toBeDefined();
    const tables = manifest.files.filter((f) => !f.derived).map((f) => f.table);
    for (const required of [
      "members",
      "positions",
      "member_positions",
      "committees",
      "initiatives",
      "initiative_owners",
      "progress_updates",
      "blockers",
      "communications",
      "communication_participants",
      "communication_responses",
      "communication_commitments",
      "contacts",
      "departments",
      "relationship_owners",
      "decisions",
      "documents",
      "record_links",
      "tasks",
      "custom_field_defs",
      "terms",
      "settings",
      "finance_statuses",
      "finance_requests",
      "finance_actions",
      "meeting_minutes",
      "minutes_suggestions",
    ])
      expect(tables).toContain(required);
    expect(
      manifest.files.some((f) => f.file === "data/custom_field_values.csv"),
    ).toBe(true);
  });

  it("holds each table's rows exactly as the source has them", async () => {
    const db = admin();
    for (const file of manifest.files.filter((f) => !f.derived)) {
      const { count } = await db
        .from(file.table as "members")
        .select("*", { count: "exact", head: true });
      expect(file.rows, file.table!).toBe(count);
    }
  });

  it("includes finance requests, their actions and statuses, without the search column", () => {
    const requests = strFromU8(files["data/finance_requests.csv"]!);
    expect(requests).toContain(financeRef);
    expect(requests).toContain(FINANCE_TITLE);
    expect(requests.split("\r\n")[0]).not.toContain("search_vector");
    expect(strFromU8(files["data/finance_actions.csv"]!)).toContain(
      "Logged for the term export",
    );
    expect(manifest.notes.join(" ")).toContain("FIN-");
  });

  it("includes minutes, their suggestions and the minutes file", () => {
    const rows = strFromU8(files["data/meeting_minutes.csv"]!);
    expect(rows).toContain(MINUTES_TITLE);
    expect(rows).toContain("Pasted minutes text");
    expect(strFromU8(files["data/minutes_suggestions.csv"]!)).toContain(
      "Term export suggestion",
    );
    const entry = manifest.documents.find((d) => d.id === minutesDocId);
    expect(entry?.status).toBe("included");
    expect(strFromU8(files[entry!.file!]!)).toBe("term export minutes file");
  });

  it("includes the attached documents' files", () => {
    const entry = manifest.documents.find((d) => d.id === docId);
    expect(entry?.status).toBe("included");
    expect(strFromU8(files[entry!.file!]!)).toBe("term export attachment");
  });

  it("protects formula cells and starts CSVs with a byte order mark", () => {
    const csv = strFromU8(files["data/initiatives.csv"]!);
    expect([...files["data/initiatives.csv"]!.subarray(0, 3)]).toEqual([
      0xef, 0xbb, 0xbf,
    ]);
    expect(csv).toContain("'=1+1 formula-looking summary");
    expect(csv).not.toMatch(/(^|,)=1\+1 formula/m);
  });

  it("never holds a personal notebook entry, or any notebook entry", () => {
    const everything = [
      ...Object.entries(files).map(
        ([name, data]) => name + "\n" + strFromU8(data),
      ),
    ].join("\n");
    expect(everything).not.toContain(MARKER);
    expect(everything).not.toContain(SHARED_MARKER);
    expect(Object.keys(files).join(" ")).not.toMatch(/notebook/i);
  });

  it("is refused by the database gate for everyone below Leadership", async () => {
    const refused = await senatorClient.rpc("term_export_gate");
    expect(refused.error?.code).toBe("42501");
    const allowed = await leader.rpc("term_export_gate");
    expect(allowed.error).toBeNull();
  });

  it("re-imports into a blank database with matching record counts", async () => {
    const dir = mkdtempSync(join(tmpdir(), "term-export-"));
    try {
      const zipPath = join(dir, "export.zip");
      writeFileSync(zipPath, zipBytes);

      psql("postgres", `create database ${scratch}`);
      psql(scratch, STUBS);
      const migrations = readdirSync(join(ROOT, "supabase/migrations"))
        .filter((f) => f.endsWith(".sql"))
        .sort();
      for (const file of migrations)
        psql(
          scratch,
          readFileSync(join(ROOT, "supabase/migrations", file), "utf8"),
        );
      // The production seed (reference data) goes in first, as in a real new database.
      psql(scratch, readFileSync(join(ROOT, "supabase/seed/seed.sql"), "utf8"));

      // Refuses a database that is not blank unless told to replace the seed's rows.
      expect(() =>
        importTermExport({ zipPath, db: scratch, container: CONTAINER }),
      ).toThrow(/not blank/);

      const { counts } = importTermExport({
        zipPath,
        db: scratch,
        container: CONTAINER,
        replace: true,
      });
      const source = admin();
      for (const file of manifest.files.filter((f) => !f.derived)) {
        expect(counts[file.table!], `${file.table} imported`).toBe(file.rows);
        const { count } = await source
          .from(file.table as "members")
          .select("*", { count: "exact", head: true });
        expect(counts[file.table!], `${file.table} source`).toBe(count);
      }

      // Ids and refs are kept, a protected cell comes back as it was, and the next ref follows.
      const row = psql(
        scratch,
        `select ref, progress_summary from public.initiatives where ref = '${initiativeRef}'`,
      ).trim();
      expect(row).toBe(`${initiativeRef}|=1+1 formula-looking summary`);
      const options = psql(
        scratch,
        "select options from public.custom_field_defs where key like 'e2e_term_%' order by key",
      );
      expect(
        options
          .trim()
          .split("\n")
          .map((o) => JSON.parse(o)),
      ).toEqual([SEASONS, []]);
      const next = psql(
        scratch,
        "select nextval('public.initiative_ref_seq')",
      ).trim();
      expect(Number(next)).toBeGreaterThan(Number(initiativeRef.slice(4)));

      // Finance rows come back with their ref, amount and status, and the FIN- sequence follows.
      const finance = psql(
        scratch,
        `select ref, requested_amount_cents, rso_name from public.finance_requests where ref = '${financeRef}'`,
      ).trim();
      expect(finance).toBe(`${financeRef}|12345|E2E Export Club`);
      const nextFin = psql(
        scratch,
        "select nextval('public.finance_request_ref_seq')",
      ).trim();
      expect(Number(nextFin)).toBeGreaterThan(Number(financeRef.slice(4)));

      // A next action keeps the contact it belongs to.
      expect(
        psql(
          scratch,
          "select contact_id from public.tasks where title = 'E2E term export contact task'",
        ).trim(),
      ).toBe(contactId);

      // Minutes come back with their file link and their suggestion.
      const minutesRow = psql(
        scratch,
        `select m.title, m.document_id, (select count(*) from public.minutes_suggestions s where s.minutes_id = m.id) from public.meeting_minutes m where m.title = '${MINUTES_TITLE}'`,
      ).trim();
      expect(minutesRow).toBe(`${MINUTES_TITLE}|${minutesDocId}|1`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      psql("postgres", `drop database if exists ${scratch}`);
    }
  }, 240_000);
});
