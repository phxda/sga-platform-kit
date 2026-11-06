import { expect as baseExpect, test } from "./helpers/test";
import { enforcesTiming, PERF } from "./helpers/perf";
import type { Locator, Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  unique,
} from "./helpers/supabase";

// Task 4.1, +New quick actions. Every test signs in as members created here (concurrent
// sign-ins of one user clash) and works on records titled "E2E ...", which
// e2e/helpers/cleanup.ts removes with everything linked to them.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, position = "Caucus Senator") {
  const email = demoEmail(`e2e-quick-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const { memberId } = await createActiveMember({
    email,
    fullName,
    positionName: position,
  });
  return { email, fullName, memberId };
}

/** An open initiative the member started and leads, so they may post updates on it. */
async function seedInitiative(originatorId: string) {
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
      title: `E2E ${unique("Quiet study rooms")}`,
      description: "Created by an end-to-end test.",
      originating_member_id: originatorId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id, ref, title")
    .single();
  await db
    .from("initiative_owners")
    .insert({ initiative_id: data!.id, role: "lead", member_id: originatorId });
  return data!;
}

/** A contact in a department of its own, both titled "E2E ...". */
async function seedContact() {
  const db = admin();
  const { data: department } = await db
    .from("departments")
    .insert({ ref: "", name: `E2E ${unique("Library Services")}` })
    .select("id, ref, name")
    .single();
  const { data: contact } = await db
    .from("contacts")
    .insert({
      ref: "",
      full_name: `E2E ${unique("Dana Reyes")}`,
      department_id: department!.id,
    })
    .select("id, ref, full_name")
    .single();
  return { department: department!, contact: contact! };
}

/** Tap one: +New in the top bar (or the phone bottom bar). */
function newButton(page: Page, phone = false): Locator {
  return phone
    ? page
        .getByRole("navigation", { name: "Quick" })
        .getByRole("button", { name: "New" })
    : page.getByRole("banner").getByRole("button", { name: /^New/ });
}

const menu = (page: Page) =>
  page.getByRole("dialog", { name: "New", exact: true });

/** Tap two: the action in the menu. */
async function choose(page: Page, action: string) {
  await menu(page)
    .getByRole("button", { name: new RegExp(`^${action}`) })
    .click();
}

/** The spec's six common tasks: the menu entry, and the sheet and field it opens. */
const SIX = [
  {
    action: "Log communication",
    sheet: "Log communication",
    field: "Subject and purpose",
  },
  { action: "Post update", sheet: "Post update", field: "Initiative" },
  { action: "Add follow-up", sheet: "Add follow-up", field: "Next action" },
  { action: "New initiative", sheet: "New initiative", field: "Title" },
  {
    action: "Record meeting outcome",
    sheet: "Record meeting outcome",
    field: "Subject and purpose",
  },
  {
    action: "Upload or link document",
    sheet: "Attach a document",
    field: "Title",
  },
] as const;

/** Opens each of the six from `path` in two taps, then closes it. */
async function reachSix(page: Page, path: string, phone = false) {
  await page.goto(path);
  for (const task of SIX) {
    let taps = 0;
    await newButton(page, phone).click();
    taps++;
    await expect(menu(page)).toBeVisible();
    await choose(page, task.action);
    taps++;
    const sheet = page.getByRole("dialog", { name: task.sheet });
    await expect(sheet.getByLabel(task.field).first()).toBeVisible();
    await expect(menu(page)).toBeHidden();
    expect(taps, `${task.action} from ${path}`).toBe(2);
    if (phone) {
      const box = await sheet.boundingBox();
      // Rounded: mid-slide the box can measure a hair over the viewport.
      expect(Math.round(box!.width)).toBeLessThanOrEqual(375);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
    await close(sheet);
  }
}

/** Close, not Escape: Escape first closes an open combobox list in the sheet. */
async function close(sheet: Locator) {
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
}

const overflow = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

test("each of the six common tasks is two taps from a list, an initiative and a contact page", async ({
  page,
}) => {
  const me = await member("reach");
  const initiative = await seedInitiative(me.memberId);
  const { contact } = await seedContact();
  await signIn(page, me.email, "/initiatives");

  await reachSix(page, "/initiatives");
  await reachSix(page, `/initiatives/${initiative.ref}`);
  await reachSix(page, `/contacts/${contact.ref}`);
});

test("on an initiative page each sheet is pre-linked to it", async ({
  page,
}) => {
  const me = await member("prelink");
  const initiative = await seedInitiative(me.memberId);
  await signIn(page, me.email, `/initiatives/${initiative.ref}`);

  await newButton(page).click();
  await expect(menu(page)).toContainText(`Opens linked to ${initiative.ref}`);
  // Shortcut hints: each entry shows its letter.
  await expect(
    menu(page).getByRole("button", { name: /^Log communication/ }),
  ).toHaveAttribute("aria-keyshortcuts", "N L");
  await choose(page, "Log communication");
  let sheet = page.getByRole("dialog", { name: "Log communication" });
  await expect(
    sheet.getByRole("button", { name: `Unlink ${initiative.ref}` }),
  ).toBeVisible();
  await close(sheet);

  for (const name of [
    "Add follow-up",
    "Record decision",
    "Add contact",
    "New initiative",
  ]) {
    await newButton(page).click();
    await choose(page, name);
    sheet = page.getByRole("dialog", { name });
    await expect(sheet.getByTestId("quick-linked-to")).toContainText(
      initiative.ref,
    );
    await close(sheet);
  }

  await newButton(page).click();
  await choose(page, "Post update");
  sheet = page.getByRole("dialog", { name: "Post update" });
  await expect(sheet.getByRole("combobox", { name: /Initiative/ })).toHaveValue(
    initiative.title,
  );
  await expect(sheet.getByLabel("What changed?")).toBeFocused();
  await close(sheet);

  await newButton(page).click();
  await choose(page, "Upload or link document");
  sheet = page.getByRole("dialog", { name: "Attach a document" });
  await expect(sheet.getByText("Attaching to")).toBeVisible();
  await expect(sheet).toContainText(initiative.ref);
});

test(
  "routine versions of the six tasks each finish in under 30 seconds",
  PERF,
  async ({ page }) => {
    const me = await member("timed");
    const initiative = await seedInitiative(me.memberId);
    const { contact } = await seedContact();
    const db = admin();
    await signIn(page, me.email, `/contacts/${contact.ref}`);

    // Log a communication, from the contact's page: the contact is already chosen.
    let started = Date.now();
    await newButton(page).click();
    await choose(page, "Log communication");
    let sheet = page.getByRole("dialog", { name: "Log communication" });
    await expect(
      sheet.getByRole("combobox", { name: /Who did you contact/ }),
    ).toHaveValue(contact.full_name);
    await sheet
      .getByLabel("Subject and purpose")
      .fill(`E2E Hours ${unique("s")}`);
    await sheet.getByLabel("What happened").fill("Asked about weekend hours.");
    await sheet.getByRole("button", { name: /^Log communication/ }).click();
    await expect(page.getByText(/^Logged COM-\d+/)).toBeVisible();
    await expect(sheet).toBeHidden();
    if (enforcesTiming()) expect(Date.now() - started).toBeLessThan(30_000);

    // Record a meeting outcome, by keyboard: N then M. The channel is Meeting already.
    started = Date.now();
    await page.locator("body").press("n");
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press("m");
    sheet = page.getByRole("dialog", { name: "Record meeting outcome" });
    await expect(sheet.getByRole("radio", { name: "Meeting" })).toBeChecked();
    const meeting = `E2E Meeting ${unique("s")}`;
    await sheet.getByLabel("Subject and purpose").fill(meeting);
    await sheet
      .getByLabel("What happened")
      .fill("Agreed to pilot longer hours.");
    await sheet
      .getByRole("button", { name: /^Record meeting outcome/ })
      .click();
    await expect(page.getByText(/^Logged COM-\d+/).last()).toBeVisible();
    await expect(sheet).toBeHidden();
    if (enforcesTiming()) expect(Date.now() - started).toBeLessThan(30_000);
    const { data: logged } = await db
      .from("communications")
      .select("contact_id, communication_channels(kind)")
      .eq("subject", meeting)
      .single();
    expect(logged!.contact_id).toBe(contact.id);
    expect(logged!.communication_channels?.kind).toBe("meeting");

    // Update an initiative, from its page.
    await page.goto(`/initiatives/${initiative.ref}`);
    started = Date.now();
    await newButton(page).click();
    await choose(page, "Post update");
    sheet = page.getByRole("dialog", { name: "Post update" });
    await sheet.getByLabel("What changed?").fill("Library agreed to a trial.");
    await sheet.getByRole("button", { name: /^Post update/ }).click();
    await expect(
      page.getByText("Update posted", { exact: true }),
    ).toBeVisible();
    await expect(sheet).toBeHidden();
    if (enforcesTiming()) expect(Date.now() - started).toBeLessThan(30_000);
    await expect(
      page.getByText("Library agreed to a trial.").first(),
    ).toBeVisible();

    // Add a follow-up on the initiative (owner me, due in a week by default).
    started = Date.now();
    await newButton(page).click();
    await choose(page, "Add follow-up");
    sheet = page.getByRole("dialog", { name: "Add follow-up" });
    const followUp = `E2E Send the proposal ${unique("t")}`;
    await sheet.getByLabel("Next action").fill(followUp);
    await sheet.getByRole("button", { name: "Add follow-up" }).click();
    await expect(page.getByText(/^Added TSK-\d+/)).toBeVisible();
    await expect(sheet).toBeHidden();
    if (enforcesTiming()) expect(Date.now() - started).toBeLessThan(30_000);
    const { data: task } = await db
      .from("tasks")
      .select("initiative_id, owner_id")
      .eq("title", followUp)
      .single();
    expect(task).toEqual({
      initiative_id: initiative.id,
      owner_id: me.memberId,
    });

    // Upload or link a document: a link, attached to the initiative on screen.
    started = Date.now();
    await newButton(page).click();
    await choose(page, "Upload or link document");
    sheet = page.getByRole("dialog", { name: "Attach a document" });
    await sheet.getByRole("tab", { name: "Paste a link" }).click();
    await sheet.getByLabel("Address").fill("https://example.edu/proposal");
    const doc = `E2E Proposal ${unique("d")}`;
    await sheet.getByLabel("Title").fill(doc);
    await sheet.getByRole("button", { name: "Attach link" }).click();
    await expect(
      page.getByText("Link attached", { exact: true }),
    ).toBeVisible();
    await expect(sheet).toBeHidden();
    if (enforcesTiming()) expect(Date.now() - started).toBeLessThan(30_000);

    // Create a new initiative, from the list.
    await page.goto("/initiatives");
    started = Date.now();
    await newButton(page).click();
    await choose(page, "New initiative");
    sheet = page.getByRole("dialog", { name: "New initiative" });
    await sheet.getByLabel("Title").fill(`E2E ${unique("Late-night shuttle")}`);
    await sheet
      .getByLabel("Description and objectives")
      .fill("A shuttle until 2am in finals week; measured by riders.");
    await sheet.getByLabel("Target completion date").fill("12/15/2035");
    await sheet.getByLabel("Target completion date").blur();
    await sheet.getByRole("combobox", { name: "Category" }).click();
    await page.getByRole("option", { name: "Other", exact: true }).click();
    await sheet.getByRole("button", { name: /^Create initiative/ }).click();
    await expect(page).toHaveURL(/\/initiatives\/INI-\d+$/);
    if (enforcesTiming()) expect(Date.now() - started).toBeLessThan(30_000);
  },
);

test("records made from a sheet are linked to the record on screen", async ({
  page,
}) => {
  const me = await member("links");
  const { department, contact } = await seedContact();
  const db = admin();

  // A decision recorded over a contact's page is linked to the contact.
  await signIn(page, me.email, `/contacts/${contact.ref}`);
  await newButton(page).click();
  await choose(page, "Record decision");
  let sheet = page.getByRole("dialog", { name: "Record decision" });
  const decision = `E2E Keep the reading room open ${unique("d")}`;
  await sheet.getByLabel("Decision").fill(decision);
  await sheet.getByLabel("Decided by").fill("Senate vote, 18-3");
  await sheet.getByRole("button", { name: /^Record decision/ }).click();
  await expect(
    page.getByText("Decision recorded", { exact: true }),
  ).toBeVisible();
  await expect(sheet).toBeHidden();
  const { data: saved } = await db
    .from("decisions")
    .select("id")
    .eq("title", decision)
    .single();
  // The link is made right after the save, while the sheet closes.
  await expect
    .poll(async () => {
      const { data } = await db
        .from("record_links_both")
        .select("linked_type, linked_id")
        .eq("record_type", "decision")
        .eq("record_id", saved!.id);
      return data;
    })
    .toEqual([{ linked_type: "contact", linked_id: contact.id }]);

  // A contact added over a department's page belongs to that department.
  await page.goto(`/departments/${department.ref}`);
  await newButton(page).click();
  await choose(page, "Add contact");
  sheet = page.getByRole("dialog", { name: "Add contact" });
  await expect(
    sheet.getByRole("combobox", { name: "Department or organization" }),
  ).toContainText(department.name);
  const colleague = `E2E ${unique("Sam Ortiz")}`;
  await sheet.getByLabel("Name").fill(colleague);
  await sheet.getByRole("button", { name: /^Add contact/ }).click();
  await expect(page.getByText("Contact added", { exact: true })).toBeVisible();
  await expect(sheet).toBeHidden();
  const { data: added } = await db
    .from("contacts")
    .select("department_id")
    .eq("full_name", colleague)
    .single();
  expect(added!.department_id).toBe(department.id);
});

test("tiers see only the actions they can use", async ({ page, browser }) => {
  // Executive tier: logs records but creates no initiatives and posts no updates.
  const exec = await member("exec", "Treasurer");
  await signIn(page, exec.email, "/");
  await newButton(page).click();
  await expect(
    menu(page).getByRole("list", { name: "Create or log" }).getByRole("button"),
  ).toHaveText([
    /^Log communication/,
    /^Add contact/,
    /^Record decision/,
    /^Add follow-up/,
    /^Record meeting outcome/,
    /^Upload or link document/,
    /^Upload minutes/,
  ]);
  // A letter for a hidden action does nothing.
  await page.keyboard.press("i");
  await expect(
    page.getByRole("dialog", { name: "New initiative" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Viewer tier: no +New at all, and N opens nothing.
  const viewer = await member("viewer", "SGA Advisor");
  const context = await browser.newContext();
  const viewerPage = await context.newPage();
  await signIn(viewerPage, viewer.email, "/initiatives");
  await expect(
    viewerPage.getByRole("heading", { level: 1, name: "Initiatives" }),
  ).toBeVisible();
  await expect(newButton(viewerPage)).toHaveCount(0);
  await viewerPage.locator("body").press("n");
  await expect(viewerPage.getByRole("dialog")).toHaveCount(0);
  await context.close();
});

test("the menu and its sheets fit a 375px phone, opened from the bottom bar", async ({
  page,
}) => {
  const me = await member("phone");
  const initiative = await seedInitiative(me.memberId);
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, me.email, `/initiatives/${initiative.ref}`);
  await newButton(page, true).click();
  await expect(menu(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const box = await menu(page).boundingBox();
  expect(Math.round(box!.width)).toBeLessThanOrEqual(375);
  await close(menu(page));
  await reachSix(page, `/initiatives/${initiative.ref}`, true);
});
