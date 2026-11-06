import type { Locator, Page } from "@playwright/test";
import { expect as baseExpect, test } from "./helpers/test";
import { enforcesTiming, PERF } from "./helpers/perf";
import {
  admin,
  createActiveMember,
  demoEmail,
  ensureCommittee,
  ensurePosition,
  unique,
} from "./helpers/supabase";

// Task 10.3, the six common tasks timed from a cold start. quick-actions.spec.ts times them
// from the page they belong to (the contact or initiative is already chosen). Here a Senator
// starts every task on the Home dashboard, as after signing in, and has to find the contact,
// the initiative or the record in the sheet itself. Each run is done twice: on a desktop and
// on a 375px phone through the bottom bar. Every task must finish in under 30 seconds (the
// spec's "about 30 seconds"); the `perf` project enforces it, and each time is printed and
// attached to the test so the report can quote it. Records are titled "E2E ..." and made by
// members created here, so e2e/helpers/cleanup.ts removes them.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(180_000);

const LIMIT_MS = 30_000;

type Seeded = {
  email: string;
  initiative: { id: string; ref: string; title: string };
  contact: { id: string; full_name: string };
};

async function seed(who: string): Promise<Seeded> {
  const email = demoEmail(`e2e-usability-${who}`);
  const { memberId } = await createActiveMember({
    email,
    fullName: `E2E Usability ${who} ${unique("m").slice(2)}`,
    positionName: "Caucus Senator",
  });
  const db = admin();
  const [status, category] = await Promise.all([
    db
      .from("initiative_statuses")
      .select("id")
      .eq("label", "In Progress")
      .single(),
    db.from("categories").select("id").eq("label", "Other").single(),
  ]);
  const stamp = unique("u").slice(2);
  const { data: initiative } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title: `E2E Usability study rooms ${stamp}`,
      description: "Created by an end-to-end test.",
      originating_member_id: memberId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id, ref, title")
    .single();
  await db.from("initiative_owners").insert({
    initiative_id: initiative!.id,
    role: "lead",
    member_id: memberId,
  });
  const { data: contact } = await db
    .from("contacts")
    .insert({ ref: "", full_name: `E2E Usability Contact ${stamp}` })
    .select("id, full_name")
    .single();
  return { email, initiative: initiative!, contact: contact! };
}

/** Times one task, records it, and (in the perf project) holds it under 30 seconds. */
async function timed(label: string, run: () => Promise<void>) {
  const started = Date.now();
  await run();
  const ms = Date.now() - started;
  const line = `${label}: ${(ms / 1000).toFixed(1)}s`;
  console.log(`[six tasks] ${line}`);
  test.info().annotations.push({ type: "timing", description: line });
  if (enforcesTiming()) expect(ms, line).toBeLessThan(LIMIT_MS);
}

const menu = (page: Page) =>
  page.getByRole("dialog", { name: "New", exact: true });

/** +New, then the action: the top bar on a desktop, the bottom bar on a phone. */
async function open(page: Page, phone: boolean, action: string, sheet: string) {
  const plus = phone
    ? page
        .getByRole("navigation", { name: "Quick" })
        .getByRole("button", { name: "New" })
    : page.getByRole("banner").getByRole("button", { name: /^New/ });
  await plus.click();
  await menu(page)
    .getByRole("button", { name: new RegExp(`^${action}`) })
    .click();
  const dialog = page.getByRole("dialog", { name: sheet });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Types into a combobox and takes the first match. */
async function choose(box: Locator, text: string) {
  await box.fill(text);
  await box.press("Enter");
  await expect(box).toHaveValue(text);
}

async function sixTasks(page: Page, s: Seeded, phone: boolean) {
  const where = phone ? "phone" : "desktop";
  const stamp = unique("t").slice(2);
  const home = async () => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: "Home Dashboard" }),
    ).toBeVisible();
  };

  // 1. Log a communication: find the contact, say what it was about.
  await home();
  await timed(`${where}, log a communication`, async () => {
    const sheet = await open(
      page,
      phone,
      "Log communication",
      "Log communication",
    );
    await choose(
      sheet.getByRole("combobox", { name: /Who did you contact/ }),
      s.contact.full_name,
    );
    await sheet
      .getByLabel("Subject and purpose")
      .fill(`E2E Usability hours ${stamp}`);
    await sheet.getByLabel("What happened").fill("Asked about weekend hours.");
    await sheet.getByRole("button", { name: /^Log communication/ }).click();
    await expect(page.getByText(/^Logged COM-\d+/)).toBeVisible();
    await expect(sheet).toBeHidden();
  });

  // 2. Record a meeting outcome.
  await home();
  await timed(`${where}, record a meeting outcome`, async () => {
    const sheet = await open(
      page,
      phone,
      "Record meeting outcome",
      "Record meeting outcome",
    );
    await expect(sheet.getByRole("radio", { name: "Meeting" })).toBeChecked();
    await choose(
      sheet.getByRole("combobox", { name: /Who did you meet with/ }),
      s.contact.full_name,
    );
    await sheet
      .getByLabel("Subject and purpose")
      .fill(`E2E Usability sync ${stamp}`);
    await sheet
      .getByLabel("What happened")
      .fill("Agreed to pilot longer hours.");
    await sheet
      .getByRole("button", { name: /^Record meeting outcome/ })
      .click();
    await expect(page.getByText(/^Logged COM-\d+/)).toBeVisible();
    await expect(sheet).toBeHidden();
  });

  // 3. Update an initiative: find it, say what changed.
  await home();
  await timed(`${where}, update an initiative`, async () => {
    const sheet = await open(page, phone, "Post update", "Post update");
    await choose(
      sheet.getByRole("combobox", { name: /Initiative/ }),
      s.initiative.title,
    );
    await sheet
      .getByLabel("What changed?")
      .fill(`E2E Usability: library agreed to a trial ${stamp}.`);
    await sheet.getByRole("button", { name: /^Post update/ }).click();
    await expect(
      page.getByText("Update posted", { exact: true }),
    ).toBeVisible();
    await expect(sheet).toBeHidden();
  });

  // 4. Add a follow-up (owner: me, due in a week, by default).
  await home();
  const followUp = `E2E Usability send the proposal ${stamp}`;
  await timed(`${where}, add a follow-up`, async () => {
    const sheet = await open(page, phone, "Add follow-up", "Add follow-up");
    await sheet.getByLabel("Next action").fill(followUp);
    await sheet.getByRole("button", { name: "Add follow-up" }).click();
    await expect(page.getByText(/^Added TSK-\d+/)).toBeVisible();
    await expect(sheet).toBeHidden();
  });

  // 5. Create a new initiative: the four required fields.
  await home();
  await timed(`${where}, create a new initiative`, async () => {
    const sheet = await open(page, phone, "New initiative", "New initiative");
    await sheet
      .getByLabel("Title")
      .fill(`E2E Usability late-night shuttle ${stamp}`);
    await sheet
      .getByLabel("Description and objectives")
      .fill("A shuttle until 2am in finals week; measured by riders.");
    await sheet.getByLabel("Target completion date").fill("12/15/2035");
    await sheet.getByLabel("Target completion date").blur();
    await sheet.getByRole("combobox", { name: "Category" }).click();
    await page.getByRole("option", { name: "Other", exact: true }).click();
    await sheet.getByRole("button", { name: /^Create initiative/ }).click();
    // The new page opens; it may take the whole budget, and the timing check judges that.
    await expect(page).toHaveURL(/\/initiatives\/INI-\d+$/, {
      timeout: LIMIT_MS,
    });
  });

  // 6. Link a document: choose the initiative it belongs to, paste the link.
  await home();
  await timed(`${where}, upload or link a document`, async () => {
    const sheet = await open(
      page,
      phone,
      "Upload or link document",
      "Attach a document",
    );
    await sheet
      .getByLabel("Search by title or paste an ID")
      .fill(s.initiative.ref);
    await sheet
      .getByRole("button", { name: `Choose ${s.initiative.title}` })
      .click();
    await sheet.getByRole("tab", { name: "Paste a link" }).click();
    await sheet.getByLabel("Address").fill("https://example.edu/proposal");
    await sheet.getByLabel("Title").fill(`E2E Usability proposal ${stamp}`);
    await sheet.getByRole("button", { name: "Attach link" }).click();
    await expect(
      page.getByText("Link attached", { exact: true }),
    ).toBeVisible();
    await expect(sheet).toBeHidden();
  });

  // Everything landed where it should.
  const db = admin();
  const { data: task } = await db
    .from("tasks")
    .select("id")
    .eq("title", followUp);
  expect(task).toHaveLength(1);
  const { data: docs } = await db
    .from("documents")
    .select("id")
    .eq("title", `E2E Usability proposal ${stamp}`);
  expect(docs).toHaveLength(1);
}

test(
  "the six common tasks each take under 30 seconds from the Home dashboard on a desktop",
  PERF,
  async ({ page }) => {
    const s = await seed("desk");
    await page.goto(
      `/dev/sign-in?email=${encodeURIComponent(s.email)}&next=${encodeURIComponent("/")}`,
    );
    await sixTasks(page, s, false);
  },
);

test(
  "the six common tasks each take under 30 seconds from the Home dashboard on a phone",
  PERF,
  async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const s = await seed("phone");
    await page.goto(
      `/dev/sign-in?email=${encodeURIComponent(s.email)}&next=${encodeURIComponent("/")}`,
    );
    await sixTasks(page, s, true);
  },
);

test(
  "logging a finance action takes under 30 seconds from the Finance tab",
  PERF,
  async ({ page }) => {
    await ensurePosition("E2E Usability Finance Leadership", "leadership", {
      group: "executive",
    });
    const email = demoEmail("e2e-usability-finance");
    const { memberId } = await createActiveMember({
      email,
      fullName: `E2E Usability Finance ${unique("m").slice(2)}`,
      positionName: "E2E Usability Finance Leadership",
    });
    const db = admin();
    const { data: status } = await db
      .from("finance_statuses")
      .select("id")
      .eq("is_default", true)
      .single();
    const title = `E2E Usability finance ${unique("f").slice(2)}`;
    const { data: request } = await db
      .from("finance_requests")
      .insert({
        ref: "",
        title,
        description: "Created by an end-to-end test.",
        requested_amount_cents: 80_000,
        status_id: status!.id,
        status_changed_at: new Date().toISOString(),
        sga_contact_member_id: memberId,
      })
      .select("ref")
      .single();
    await page.goto(
      `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent("/finance")}`,
    );
    await expect(
      page.getByRole("heading", { name: "Finance", exact: true }),
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    await timed("log a finance action", async () => {
      await page.getByRole("link", { name: title }).first().click();
      await expect(page).toHaveURL(new RegExp(`/finance/${request!.ref}$`));
      await page.getByRole("button", { name: "Add action" }).click();
      const sheet = page.getByRole("dialog", { name: "Add action" });
      await sheet
        .getByLabel("What happened (required)")
        .fill("Called the RSO treasurer");
      await sheet.getByRole("button", { name: "Add action" }).click();
      await expect(page.getByTestId("actions-list")).toContainText(
        "Called the RSO treasurer",
      );
    });
  },
);

test(
  "uploading minutes and accepting an item takes under 30 seconds from the committee page",
  PERF,
  async ({ page }) => {
    const stamp = unique("n").slice(2);
    const committeeName = `E2E Usability Minutes ${stamp}`;
    const committeeId = await ensureCommittee(
      committeeName,
      `e2e-usability-minutes-${stamp.toLowerCase()}`,
    );
    const email = demoEmail("e2e-usability-minutes");
    const fullName = `E2E Usability Minutes ${unique("m").slice(2)}`;
    const { memberId } = await createActiveMember({
      email,
      fullName,
      positionName: "Caucus Senator",
    });
    const db = admin();
    await db
      .from("committee_memberships")
      .insert({ committee_id: committeeId, member_id: memberId });
    // The shared AI switch may have been flipped by another spec; the AI service itself is
    // the stand-in in src/server/minutes/fake.ts.
    await db
      .from("settings")
      .update({ autofill_enabled: true, minutes_enabled: true })
      .eq("id", true);
    const task = `E2E Usability minutes task ${stamp}`;
    await page.goto(
      `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(`/committees/${committeeId}?tab=minutes`)}`,
    );
    await expect(
      page.getByRole("heading", { level: 1, name: committeeName }),
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    await timed("upload minutes and accept an item", async () => {
      await page.getByRole("link", { name: "Upload minutes" }).first().click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Upload minutes" }),
      ).toBeVisible();
      await page.getByLabel(/Meeting date/).fill("11/03/2026");
      await page.getByLabel(/Meeting date/).blur();
      await page.getByRole("tab", { name: "Paste text" }).click();
      await page
        .getByLabel("Minutes text")
        .fill(`TASK: ${task} | ${fullName} | 2026-12-01 | Follow up.`);
      await page.getByRole("button", { name: "Find action items" }).click();
      await expect(page).toHaveURL(/\/minutes\/[0-9a-f-]{36}$/);
      await page.getByRole("button", { name: `Accept ${task}` }).click();
      await expect(page.getByTestId("decided")).toHaveCount(1);
    });
  },
);
