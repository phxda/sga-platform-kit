import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { extractText, getDocumentProxy } from "unpdf";
import type { Download, Locator, Page } from "@playwright/test";
import { expect as baseExpect, test } from "./helpers/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  ensureCommittee,
  ensurePosition,
  unique,
} from "./helpers/supabase";
import { parseCsv } from "./helpers/csv";

// Task 7.3, exports. Every test signs in as members created here and works on records named
// "E2E ..." so e2e/helpers/cleanup.ts removes them (notebook entries go with their owners).
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

const NOTE = unique("PERSONAL-NOTE");

test.beforeAll(async () => {
  await ensurePosition("E2E President", "leadership", { group: "executive" });
  await ensurePosition("E2E Advisor", "viewer", { group: "advisor" });
});

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, positionName: string) {
  const email = demoEmail(`e2e-export-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const created = await createActiveMember({ email, fullName, positionName });
  return { email, fullName, ...created };
}

async function initiative(title: string, leadId: string) {
  const db = admin();
  const [status, category] = await Promise.all([
    db
      .from("initiative_statuses")
      .select("id")
      .eq("label", "In Progress")
      .single(),
    db.from("categories").select("id").eq("label", "Other").single(),
  ]);
  const { data, error } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title,
      description: "Created by an end-to-end test.",
      originating_member_id: leadId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
      progress_summary: "=HYPERLINK(1) summary that looks like a formula",
      lessons_learned: "LESSON-ALPHA start the survey earlier",
      handoff_notes: "HANDOFF-BETA call the registrar first",
    })
    .select("id, ref")
    .single();
  if (error) throw error;
  await db
    .from("initiative_owners")
    .insert({ initiative_id: data!.id, role: "lead", member_id: leadId });
  await db.from("progress_updates").insert({
    initiative_id: data!.id,
    author_id: leadId,
    body: "UPDATE-GAMMA drafted the survey",
  });
  await db.from("blockers").insert({
    initiative_id: data!.id,
    description: "BLOCKER-DELTA waiting on the registrar",
    raised_by: leadId,
  });
  return { id: data!.id, ref: data!.ref };
}

async function download(page: Page, link: Locator) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    link.click(),
  ]);
  return read(file);
}

async function read(file: Download) {
  const path = await file.path();
  return { name: file.suggestedFilename(), bytes: readFileSync(path) };
}

async function pdfText(bytes: Buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}

const csvRows = (bytes: Buffer) =>
  parseCsv(bytes.toString("utf8")).filter((r) => r.length > 1 || r[0] !== "");

test("CSV of a list holds exactly the visible rows, for a Viewer and for Leadership, with formulas defused", async ({
  page,
}) => {
  const lead = await member("leader", "E2E President");
  const viewer = await member("viewer", "E2E Advisor");
  const ini = await initiative(`E2E Export list ${unique("i")}`, lead.memberId);
  const counts: Record<string, number> = {};

  for (const who of [viewer, lead]) {
    // Filtered to one fresh member so parallel specs cannot change the count.
    await signIn(
      page,
      who.email,
      `/initiatives?scope=all&member=${lead.memberId}`,
    );
    const shown = Number(
      (await page.getByTestId("result-count").first().innerText()).match(
        /\d+/,
      )![0],
    );
    const link = page.getByRole("link", { name: "Export CSV" });
    const href = (await link.getAttribute("href"))!;
    const response = await page.request.get(href);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/csv");
    const rows = csvRows(Buffer.from(await response.body()));
    // Header plus one row per visible initiative (the list shows up to 500).
    expect(rows.length - 1).toBe(Math.min(shown, 500));
    counts[who.email] = rows.length - 1;
    const text = Buffer.from(await response.body()).toString("utf8");
    expect(text.charCodeAt(0)).toBe(0xfeff);
    if (who === lead) {
      expect(text).toContain(ini.ref);
      // The cell that starts with = is prefixed, so a spreadsheet never runs it.
      expect(text).toContain("'=HYPERLINK(1) summary");
      expect(text).not.toMatch(/(^|,)=HYPERLINK/m);
    }
  }
  expect(counts[lead.email]).toBeGreaterThanOrEqual(1);

  // The button downloads a file with a safe name.
  await signIn(page, lead.email, "/initiatives");
  const file = await download(
    page,
    page.getByRole("link", { name: "Export CSV" }),
  );
  expect(file.name).toBe("initiatives.csv");
});

test("a report downloads as CSV and as a PDF with the logo placeholder and American dates", async ({
  page,
}) => {
  const lead = await member("report", "E2E President");
  await signIn(page, lead.email, "/reports");
  const csv = await download(page, page.getByTestId("export-csv"));
  expect(csv.name).toMatch(/^organization-report-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(csv.bytes.toString("utf8")).toContain("Initiatives in the period");

  const pdf = await download(page, page.getByTestId("export-pdf"));
  expect(pdf.name).toMatch(/\.pdf$/);
  expect(pdf.bytes.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdf.bytes.length).toBeGreaterThan(1500);
  const text = await pdfText(pdf.bytes);
  expect(text).toContain("Organization report");
  expect(text).toContain("Portfolio by status");
  expect(text).toMatch(
    /[A-Z][a-z]{2} \d{1,2}, \d{4} to [A-Z][a-z]{2} \d{1,2}, \d{4}/,
  );
  expect(text).toContain("LOGO");
});

test("a custom report exports from the builder, and a bad request is refused", async ({
  page,
}) => {
  const lead = await member("custom", "E2E President");
  await signIn(page, lead.email, "/reports/builder");
  const csv = await download(page, page.getByTestId("export-csv"));
  expect(csv.name).toMatch(/\.csv$/);
  expect(csvRows(csv.bytes).length).toBeGreaterThanOrEqual(1);
  const pdf = await download(page, page.getByTestId("export-pdf"));
  expect(pdf.bytes.subarray(0, 5).toString()).toBe("%PDF-");

  const bad = await page.request.get(
    "/api/export/csv/report?report=custom&definition=%7Bnope",
  );
  expect(bad.status()).toBe(400);
});

test("the initiative PDF carries history, updates, blockers, lessons and handoff notes", async ({
  page,
}) => {
  const lead = await member("pdf", "E2E President");
  const ini = await initiative(`E2E Export pdf ${unique("i")}`, lead.memberId);
  await signIn(page, lead.email, `/initiatives/${ini.ref}`);
  const pdf = await download(page, page.getByTestId("export-pdf"));
  expect(pdf.name).toBe(`${ini.ref}.pdf`);
  expect(pdf.bytes.subarray(0, 5).toString()).toBe("%PDF-");
  const text = await pdfText(pdf.bytes);
  for (const needle of [
    ini.ref,
    "Handoff notes",
    "HANDOFF-BETA",
    "LESSON-ALPHA",
    "UPDATE-GAMMA",
    "BLOCKER-DELTA",
    "Full history",
    "Progress updates",
    "Communications",
    "Decisions",
  ])
    expect(text).toContain(needle);
});

test("the end-of-term ZIP is for Leadership only, and no export holds a personal note", async ({
  page,
}) => {
  const lead = await member("term", "E2E President");
  const senator = await member("senator", "Caucus Senator");
  await admin()
    .from("notebook_entries")
    .insert([
      { owner_id: senator.memberId, visibility: "personal", body: NOTE },
      {
        owner_id: senator.memberId,
        visibility: "shared",
        body: `${NOTE}-shared`,
      },
      { owner_id: lead.memberId, visibility: "personal", body: `${NOTE}-lead` },
    ]);
  const ini = await initiative(`E2E Export term ${unique("i")}`, lead.memberId);

  // A Senator is refused.
  await signIn(page, senator.email, "/my-work");
  const refused = await page.request.get("/api/export/term");
  expect(refused.status()).toBe(403);
  // Their own exports never carry their note either.
  const mine = await page.request.get("/api/export/csv/tasks");
  expect(mine.status()).toBe(200);
  expect(await mine.text()).not.toContain(NOTE);

  // Leadership gets the package.
  await signIn(page, lead.email, "/settings");
  const link = page.getByTestId("export-term");
  await expect(link).toBeVisible();
  const zip = await download(page, link);
  expect(zip.name).toMatch(/^sga-end-of-term-export-\d{4}-\d{2}-\d{2}\.zip$/);
  const files = unzipSync(new Uint8Array(zip.bytes));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]!));
  expect(manifest.schemaVersion).toBe(1);
  expect(manifest.totals.tables).toBeGreaterThan(20);
  expect(strFromU8(files["data/initiatives.csv"]!)).toContain(ini.ref);
  for (const [name, data] of Object.entries(files)) {
    expect(name).not.toMatch(/notebook/i);
    expect(strFromU8(data)).not.toContain(NOTE);
  }

  // The PDFs and the other CSVs as Leadership: no note.
  const pdf = await page.request.get(`/api/export/pdf/initiative/${ini.ref}`);
  expect(await pdfText(Buffer.from(await pdf.body()))).not.toContain(NOTE);
  for (const kind of ["communications", "decisions", "contacts", "tasks"]) {
    const res = await page.request.get(`/api/export/csv/${kind}`);
    expect(res.status()).toBe(200);
    expect(await res.text()).not.toContain(NOTE);
  }
});

test("exports need a signed-in member and unknown exports are not found", async ({
  page,
  request,
}) => {
  const signedOut = await request.get("/api/export/csv/initiatives", {
    maxRedirects: 0,
  });
  expect([302, 303, 307, 308]).toContain(signedOut.status());
  expect(signedOut.headers()["location"]).toContain("/sign-in");
  const term = await request.get("/api/export/term", { maxRedirects: 0 });
  expect([302, 303, 307, 308]).toContain(term.status());

  const who = await member("known", "E2E Advisor");
  await signIn(page, who.email, "/initiatives");
  expect((await page.request.get("/api/export/csv/nothing")).status()).toBe(
    404,
  );
});

test("the export buttons fit a 375px screen", async ({ page }) => {
  const lead = await member("phone", "E2E President");
  const ini = await initiative(
    `E2E Export phone ${unique("i")}`,
    lead.memberId,
  );
  await page.setViewportSize({ width: 375, height: 812 });
  for (const [path, testId] of [
    ["/reports", "export-pdf"],
    [`/initiatives/${ini.ref}`, "export-pdf"],
    ["/settings", "export-term"],
  ] as const) {
    await signIn(page, lead.email, path);
    const button = page.getByTestId(testId);
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  await signIn(page, lead.email, "/initiatives");
  const csv = page.getByRole("link", { name: "Export CSV" });
  await expect(csv).toBeVisible();
  const box = (await csv.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(375);
});

test("the Organization report export is for Leadership, as the Reports tab is", async ({
  page,
}) => {
  const lead = await member("orglead", "E2E President");
  const senator = await member("orgsen", "Caucus Senator");
  const viewer = await member("orgview", "E2E Advisor");
  for (const who of [senator, viewer]) {
    await signIn(page, who.email, "/account");
    for (const route of ["csv", "pdf"]) {
      const res = await page.request.get(
        `/api/export/${route}/report?report=organization`,
      );
      expect(res.status(), `${route} for ${who.email}`).toBe(403);
    }
  }
  await signIn(page, lead.email, "/account");
  const ok = await page.request.get(
    "/api/export/csv/report?report=organization",
  );
  expect(ok.status()).toBe(200);
});

test("a Committee Lead exports their own committee's report from the Committees tab, and no other's", async ({
  page,
}) => {
  await ensurePosition("E2E Committee Chair", "committee_lead", {
    group: "senate_internal",
    requiresCommittee: true,
  });
  const own = await ensureCommittee("E2E Export Committee", "e2e-export-own");
  const other = await ensureCommittee("E2E Export Other", "e2e-export-other");
  const chair = await member("chair", "Caucus Senator");
  const { data: position } = await admin()
    .from("positions")
    .select("id")
    .eq("name", "E2E Committee Chair")
    .single();
  await admin().from("member_positions").insert({
    member_id: chair.memberId,
    position_id: position!.id,
    committee_id: own,
  });

  await signIn(page, chair.email, `/committees/${own}?tab=report&report=1`);
  const csv = await download(page, page.getByTestId("export-csv"));
  expect(csv.bytes.toString("utf8")).toContain("Active initiatives");
  const pdf = await download(page, page.getByTestId("export-pdf"));
  expect(await pdfText(pdf.bytes)).toContain("E2E Export Committee report");

  const refused = await page.request.get(
    `/api/export/csv/report?report=committee&subject=${other}`,
  );
  expect(refused.status()).toBe(403);
});

test("Members, Committees and follow-ups export what their pages show, follow-ups honoring the page's parameters", async ({
  page,
}) => {
  const lead = await member("tasks-lead", "E2E President");
  const a = await member("tasks-a", "Caucus Senator");
  const b = await member("tasks-b", "Caucus Senator");
  const db = admin();
  await db.from("tasks").insert([
    {
      ref: "",
      title: `E2E task for A ${unique("t")}`,
      owner_id: a.memberId,
      due_date: "2035-01-01",
    },
    {
      ref: "",
      title: `E2E task for B ${unique("t")}`,
      owner_id: b.memberId,
      due_date: "2035-01-02",
    },
  ]);
  const { data: all } = await db
    .from("tasks")
    .select("title")
    .like("title", "E2E task for %");
  const titleA = all!.find((t) => t.title.startsWith("E2E task for A"))!.title;
  const titleB = all!.find((t) => t.title.startsWith("E2E task for B"))!.title;

  // Leadership narrows the page to A, and the export follows it.
  await signIn(page, lead.email, `/calendar?member=${a.memberId}`);
  const href = await page.getByTestId("export-csv").getAttribute("href");
  expect(href).toContain(`member=${a.memberId}`);
  const mine = await (await page.request.get(href!)).text();
  expect(mine).toContain(titleA);
  expect(mine).not.toContain(titleB);

  // A Senator cannot widen it: the parameter is ignored, as on the page.
  await signIn(page, b.email, `/calendar?member=${a.memberId}`);
  const own = await (
    await page.request.get(`/api/export/csv/tasks?member=${a.memberId}`)
  ).text();
  expect(own).toContain(titleB);
  expect(own).not.toContain(titleA);

  // Members: every member the page lists is a row (others may join while parallel specs run).
  await signIn(page, lead.email, "/members");
  const listed = await page
    .getByRole("main")
    .locator('a[href^="/members/"]')
    .allInnerTexts();
  const members = csvRows(
    Buffer.from(
      await (await page.request.get("/api/export/csv/members")).body(),
    ),
  ).map((r) => r[0]);
  expect(listed.length).toBeGreaterThan(0);
  for (const name of listed) expect(members).toContain(name.trim());

  // Committees: the seven standing committees at least, with the names the app uses.
  const committees = await (
    await page.request.get("/api/export/csv/committees")
  ).text();
  expect(committees).toContain("Academic Affairs");
  expect(committees).toContain("Active initiatives");
});
