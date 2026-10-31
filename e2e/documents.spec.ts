import { expect as baseExpect, test } from "./helpers/test";
import { createClient } from "@supabase/supabase-js";
import type { Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  supabaseEnv,
  unique,
} from "./helpers/supabase";

// Task 3.10, documents and decisions. Every test signs in as members created here (concurrent
// sign-ins of one user clash). Initiatives, documents and decisions are titled "E2E ..." so
// e2e/helpers/cleanup.ts removes them and the files they uploaded.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, position: string | null) {
  const email = demoEmail(`e2e-doc-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  if (position) {
    const { memberId } = await createActiveMember({
      email,
      fullName,
      positionName: position,
    });
    return { email, fullName, memberId };
  }
  // A signed-in member who holds no position: no access to any record.
  const db = admin();
  const { data: user } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  const { data: row } = await db
    .from("members")
    .insert({ email, full_name: fullName })
    .select("id")
    .single();
  await db
    .from("members")
    .update({
      user_id: user.user!.id,
      status: "active",
      activated_at: new Date().toISOString(),
      profile_confirmed_at: new Date().toISOString(),
    })
    .eq("id", row!.id);
  return { email, fullName, memberId: row!.id };
}

async function seedInitiative(title: string, originatorId: string) {
  const db = admin();
  const [status, category] = await Promise.all([
    db
      .from("initiative_statuses")
      .select("id")
      .eq("label", "In Progress")
      .single(),
    db.from("categories").select("id").eq("label", "Other").single(),
  ]);
  const { data } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title,
      description: "Created by an end-to-end test.",
      originating_member_id: originatorId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id, ref")
    .single();
  await db
    .from("initiative_owners")
    .insert({ initiative_id: data!.id, role: "lead", member_id: originatorId });
  return { id: data!.id, ref: data!.ref };
}

/** A supabase-js client signed in as the member, so Storage and the tables see their JWT. */
async function clientFor(email: string) {
  const { url, anonKey } = supabaseEnv();
  const { data } = await admin().auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.verifyOtp({
    email,
    token: data.properties!.email_otp,
    type: "email",
  });
  if (error) throw error;
  return client;
}

const PDF = Buffer.from(
  "%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
);
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const documents = (page: Page) =>
  page.locator('[data-testid="documents-list"]:visible');

test("a document attached to an initiative is readable by exactly the people who can read the initiative", async ({
  page,
}) => {
  const db = admin();
  const uploader = await member("uploader", "Caucus Senator");
  const viewer = await member("viewer", "SGA Advisor");
  const leader = await member("leader", "President");
  const outsider = await member("outsider", null);
  const title = `E2E ${unique("Docini")}`;
  const agendaTitle = `E2E ${unique("Agenda")}`;
  const posterTitle = `E2E ${unique("Poster")}`;
  const planTitle = `E2E ${unique("Plan")}`;
  const initiative = await seedInitiative(title, uploader.memberId);

  // Upload a PDF and an image, paste a link; the three show on the initiative.
  await signIn(page, uploader.email, `/initiatives/${initiative.ref}`);
  const attach = async () => {
    await page.getByRole("button", { name: "Attach document" }).click();
    return page.getByRole("dialog", { name: "Attach a document" });
  };
  let sheet = await attach();
  await sheet.locator("#document-file").setInputFiles({
    name: "Senate agenda.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await expect(sheet.getByLabel("Title (required)")).toHaveValue(
    "Senate agenda",
  );
  await sheet.getByLabel("Title (required)").fill(agendaTitle);
  await sheet.getByRole("button", { name: "Upload and attach" }).click();
  await expect(sheet).toBeHidden();
  await expect(documents(page)).toContainText(agendaTitle);

  sheet = await attach();
  await sheet.locator("#document-file").setInputFiles({
    name: "poster.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await sheet.getByLabel("Title (required)").fill(posterTitle);
  await sheet.getByRole("button", { name: "Upload and attach" }).click();
  await expect(sheet).toBeHidden();

  sheet = await attach();
  await sheet.getByRole("tab", { name: "Paste a link" }).click();
  await sheet.getByLabel("Address (required)").fill("https://example.edu/plan");
  await sheet.getByLabel("Title (required)").fill(planTitle);
  await sheet.getByRole("button", { name: "Attach link" }).click();
  await expect(sheet).toBeHidden();
  await expect(documents(page).getByRole("listitem")).toHaveCount(3);
  await expect(
    documents(page).getByRole("link", { name: planTitle }),
  ).toHaveAttribute("href", "https://example.edu/plan");

  const { data: rows } = await db
    .from("documents")
    .select("id, title, kind, storage_path, mime_type, size_bytes")
    .like("title", "E2E %")
    .in("title", [agendaTitle, posterTitle]);
  const agenda = rows!.find((r) => r.title === agendaTitle)!;
  expect(agenda.mime_type).toBe("application/pdf");
  expect(agenda.size_bytes).toBe(PDF.length);
  expect(agenda.storage_path).toBe(`${agenda.id}/Senate_agenda.pdf`);

  // A Viewer sees the initiative's documents, previews a PDF and an image, and cannot attach.
  const viewerPage = await page.context().browser()!.newContext();
  const vp = await viewerPage.newPage();
  await signIn(vp, viewer.email, `/initiatives/${initiative.ref}`);
  await expect(documents(vp)).toContainText(agendaTitle);
  await expect(vp.getByRole("button", { name: "Attach document" })).toHaveCount(
    0,
  );
  await documents(vp).getByRole("button", { name: agendaTitle }).click();
  const preview = vp.getByRole("dialog", { name: agendaTitle });
  await expect(preview.locator("iframe")).toHaveAttribute(
    "src",
    /\/storage\/v1\/object\/sign\/documents\//,
  );
  await vp.keyboard.press("Escape");
  await documents(vp).getByRole("button", { name: posterTitle }).click();
  const image = vp
    .getByRole("dialog", { name: posterTitle })
    .getByRole("img", { name: posterTitle });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  await viewerPage.close();

  // The table row and the stored file follow the initiative, through the same API the browser uses.
  const path = agenda.storage_path!;
  const readers = await Promise.all([
    clientFor(uploader.email),
    clientFor(viewer.email),
    clientFor(leader.email),
  ]);
  for (const client of readers) {
    const row = await client
      .from("documents")
      .select("id")
      .eq("id", agenda.id)
      .maybeSingle();
    expect(row.data?.id).toBe(agenda.id);
    const file = await client.storage.from("documents").download(path);
    expect(file.error).toBeNull();
    expect(file.data?.size).toBe(PDF.length);
  }
  const stranger = await clientFor(outsider.email);
  const seen = await stranger
    .from("documents")
    .select("id")
    .eq("id", agenda.id)
    .maybeSingle();
  expect(seen.data).toBeNull();
  const denied = await stranger.storage.from("documents").download(path);
  expect(denied.error).not.toBeNull();
  const signed = await stranger.storage
    .from("documents")
    .createSignedUrl(path, 60);
  expect(signed.data).toBeNull();
  const initiativeSeen = await stranger
    .from("initiatives")
    .select("id")
    .eq("id", initiative.id)
    .maybeSingle();
  expect(initiativeSeen.data).toBeNull();

  // Once attached, the uploader cannot delete the file; Leadership can.
  await readers[0].storage.from("documents").remove([path]);
  expect(
    (await readers[1].storage.from("documents").download(path)).error,
  ).toBeNull();
  const removed = await readers[2].storage.from("documents").remove([path]);
  expect(removed.data).toHaveLength(1);
  expect(
    (await readers[1].storage.from("documents").download(path)).error,
  ).not.toBeNull();
});

test("a file over the Settings limit or of an unsupported type is refused; documents are archived", async ({
  page,
}) => {
  const db = admin();
  const uploader = await member("limit", "Caucus Senator");
  const smallTitle = `E2E ${unique("Small")}`;
  const initiative = await seedInitiative(
    `E2E ${unique("Doclimit")}`,
    uploader.memberId,
  );
  const { data: before } = await db
    .from("settings")
    .select("id, max_upload_mb")
    .single();
  try {
    await db.from("settings").update({ max_upload_mb: 1 }).eq("id", before!.id);
    await signIn(page, uploader.email, `/initiatives/${initiative.ref}`);
    await page.getByRole("button", { name: "Attach document" }).click();
    const sheet = page.getByRole("dialog", { name: "Attach a document" });
    await expect(sheet).toContainText("up to 1 MB");
    await sheet.locator("#document-file").setInputFiles({
      name: "big.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.alloc(1.5 * 1024 * 1024, 1),
    });
    await expect(sheet.getByRole("alert")).toContainText(
      "Files can be up to 1 MB",
    );
    await sheet.getByRole("button", { name: "Upload and attach" }).click();
    await expect(sheet.getByRole("alert")).toContainText("up to 1 MB");
    await sheet.locator("#document-file").setInputFiles({
      name: "tool.exe",
      mimeType: "application/x-msdownload",
      buffer: Buffer.from("MZ"),
    });
    await expect(sheet.getByRole("alert")).toContainText("isn't supported");

    // A good file goes through, then is archived (not deleted) and leaves the record.
    await sheet.locator("#document-file").setInputFiles({
      name: "ok.pdf",
      mimeType: "application/pdf",
      buffer: PDF,
    });
    await sheet.getByLabel("Title (required)").fill(smallTitle);
    await sheet.getByRole("button", { name: "Upload and attach" }).click();
    await expect(sheet).toBeHidden();
    await expect(documents(page)).toContainText(smallTitle);
    await page.getByRole("button", { name: `Archive ${smallTitle}` }).click();
    await expect(
      page.getByText("No documents yet").and(page.locator(":visible")),
    ).toBeVisible();
    const { data: row } = await db
      .from("documents")
      .select("is_archived, storage_path")
      .eq("title", smallTitle)
      .single();
    expect(row?.is_archived).toBe(true);
    const file = await db.storage
      .from("documents")
      .download(row!.storage_path!);
    expect(file.error).toBeNull();
  } finally {
    await db
      .from("settings")
      .update({ max_upload_mb: before?.max_upload_mb ?? 25 })
      .eq("id", before!.id);
  }
});

test("decisions: record, edit, link to an initiative, attach a document", async ({
  page,
}) => {
  const author = await member("decider", "Caucus Senator");
  const viewer = await member("decview", "SGA Advisor");
  const initiative = await seedInitiative(
    `E2E ${unique("Decini")}`,
    author.memberId,
  );
  const decisionTitle = `E2E ${unique("Shuttle")}`;
  const minutesTitle = `E2E ${unique("Minutes")}`;

  await signIn(page, author.email, "/decisions/new");
  await page.getByLabel("Decision (required)").fill(decisionTitle);
  await page.getByLabel("Decided by (required)").fill("Senate vote, 18-3");
  await page.getByLabel("Description").fill("Fund a night shuttle.");
  await page.getByRole("button", { name: "Record decision" }).click();
  await expect(page).toHaveURL(/\/decisions\/DEC-\d+$/);
  const ref = page.url().split("/").pop()!;
  await expect(
    page.getByRole("heading", { level: 1, name: decisionTitle }),
  ).toBeVisible();
  await expect(page.getByText("Senate vote, 18-3").first()).toBeVisible();

  // Link it to the initiative from the decision; the initiative lists it under Decisions.
  await page
    .getByRole("button", { name: "Link records" })
    .and(page.locator(":visible"))
    .click();
  const dialog = page.getByRole("dialog", { name: "Link records" });
  await dialog
    .getByLabel("Search by title or paste an ID")
    .fill(initiative.ref);
  await dialog
    .getByRole("button", { name: /^Link / })
    .first()
    .click();
  await expect(dialog).toBeHidden();
  await expect(
    page.locator('[data-testid="linked-records"]:visible'),
  ).toContainText(initiative.ref);

  // Attach a pasted link to the decision itself.
  await page.getByRole("button", { name: "Attach document" }).click();
  const sheet = page.getByRole("dialog", { name: "Attach a document" });
  await sheet.getByRole("tab", { name: "Paste a link" }).click();
  await sheet
    .getByLabel("Address (required)")
    .fill("https://example.edu/minutes");
  await sheet.getByLabel("Title (required)").fill(minutesTitle);
  await sheet.getByRole("button", { name: "Attach link" }).click();
  await expect(sheet).toBeHidden();
  await expect(documents(page)).toContainText(minutesTitle);

  // Edit.
  await expect(page.getByRole("link", { name: "Edit" })).toBeVisible();
  await page.goto(`/decisions/${ref}/edit`);
  await page.getByLabel("Decided by (required)").fill("Senate vote, 20-1");
  await page.getByRole("button", { name: "Save decision" }).click();
  await expect(page).toHaveURL(new RegExp(`/decisions/${ref}$`));
  await expect(page.getByText("Senate vote, 20-1").first()).toBeVisible();

  // The initiative page shows the decision; the list finds it by title and the Viewer reads it.
  await page.goto(`/initiatives/${initiative.ref}`);
  await expect(
    page.locator('[data-testid="linked-decisions"]:visible'),
  ).toContainText(decisionTitle);
  const viewerContext = await page.context().browser()!.newContext();
  const vp = await viewerContext.newPage();
  await signIn(
    vp,
    viewer.email,
    `/decisions?q=${encodeURIComponent(decisionTitle)}`,
  );
  await expect(
    vp.getByRole("link", { name: decisionTitle }).first(),
  ).toBeVisible();
  await vp.getByRole("link", { name: decisionTitle }).first().click();
  await expect(vp.getByRole("link", { name: "Edit" })).toHaveCount(0);
  await expect(vp.getByRole("button", { name: "Attach document" })).toHaveCount(
    0,
  );
  await expect(documents(vp)).toContainText(minutesTitle);
  await viewerContext.close();
});

test("the documents panel and decisions pages fit a 375px screen", async ({
  page,
}) => {
  const author = await member("narrow", "Caucus Senator");
  const initiative = await seedInitiative(
    `E2E ${unique("Narrow")}`,
    author.memberId,
  );
  await page.setViewportSize({ width: 375, height: 800 });
  const fits = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
  await signIn(page, author.email, `/initiatives/${initiative.ref}`);
  await page.getByRole("button", { name: "Attach document" }).click();
  const sheet = page.getByRole("dialog", { name: "Attach a document" });
  await sheet.getByRole("tab", { name: "Paste a link" }).click();
  await sheet
    .getByLabel("Address (required)")
    .fill("https://example.edu/a-very-long-address/that/keeps/going/and/going");
  await sheet
    .getByLabel("Title (required)")
    .fill("E2E A rather long document title that must wrap on a phone screen");
  await sheet.getByRole("button", { name: "Attach link" }).click();
  await expect(sheet).toBeHidden();
  await expect(documents(page)).toContainText("E2E A rather long");
  expect(await fits()).toBe(true);
  await page.goto("/decisions");
  await expect(
    page.getByRole("heading", { level: 1, name: "Decisions" }),
  ).toBeVisible();
  expect(await fits()).toBe(true);
  await page.goto("/decisions/new");
  await expect(page.getByLabel("Decision (required)")).toBeVisible();
  expect(await fits()).toBe(true);
});
