import type { Locator, Page } from "@playwright/test";
import { expect as baseExpect, test } from "./helpers/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  ensureCommittee,
  ensurePosition,
  unique,
} from "./helpers/supabase";

// Task 10.2, keyboard only. The spec's six common tasks are completed without the mouse:
// the shortcut `N` then a letter opens the form, Tab moves to each field (a field the Tab
// key cannot reach fails the test), typing and Enter fill and send it. Everything made is
// titled "E2E ..." and made by a member created here, so e2e/helpers/cleanup.ts removes it.
const expect = baseExpect.configure({ timeout: 20_000 });
test.setTimeout(180_000);

/** Tab until the element has focus; fails if it cannot be reached in a sensible number of presses. */
async function tabTo(page: Page, target: Locator, limit = 60) {
  for (let presses = 0; presses <= limit; presses++) {
    const focused = await target.evaluate(
      (el) => el === document.activeElement,
    );
    if (focused) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${target}`);
}

/** Into a Select (Radix) by keyboard: open on Enter, type the option, Enter chooses. */
async function pick(page: Page, trigger: Locator, option: string) {
  await tabTo(page, trigger);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.type(option);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeHidden();
}

async function newAction(page: Page, letter: string, sheetName: string) {
  // The page is hydrated and focus is on the page body, so the shortcut is live.
  await page.keyboard.press("n");
  await expect(
    page.getByRole("dialog", { name: "New", exact: true }),
  ).toBeVisible();
  await page.keyboard.press(letter);
  const sheet = page.getByRole("dialog", { name: sheetName });
  await expect(sheet).toBeVisible();
  return sheet;
}

test("the six common tasks are completed by keyboard alone", async ({
  page,
}) => {
  const email = demoEmail("e2e-keyboard");
  const created = await createActiveMember({
    email,
    fullName: `E2E Keyboard ${unique("m").slice(2)}`,
    positionName: "Caucus Senator",
  });
  const db = admin();
  const contactName = `E2E Keyboard Contact ${unique("c").slice(2)}`;
  await db.from("contacts").insert({ ref: "", full_name: contactName });
  const stamp = unique("k").slice(2);

  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent("/initiatives")}`,
  );
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // The first Tab on a page reaches the skip link, which moves focus to the content.
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());

  // 1. Create a new initiative.
  const title = `E2E Keyboard initiative ${stamp}`;
  let sheet = await newAction(page, "i", "New initiative");
  await expect(sheet.getByLabel("Title")).toBeFocused();
  await page.keyboard.type(title);
  await tabTo(page, sheet.getByLabel("Description and objectives"));
  await page.keyboard.type(
    "Keyboard-only run: a shuttle until 2am in finals week.",
  );
  await tabTo(page, sheet.getByLabel("Target completion date"));
  await page.keyboard.type("12/15/2035");
  await pick(page, sheet.getByRole("combobox", { name: "Category" }), "Other");
  await tabTo(page, sheet.getByRole("button", { name: /^Create initiative/ }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/initiatives\/INI-\d+$/);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.waitForLoadState("networkidle");
  // The page is new: clear any focus the navigation left in a control.
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());

  // 2. Update the initiative.
  sheet = await newAction(page, "u", "Post update");
  const update = `E2E Keyboard update ${stamp}`;
  await expect(sheet.getByLabel("What changed?")).toBeFocused();
  await page.keyboard.type(update);
  await tabTo(page, sheet.getByRole("button", { name: /^Post update/ }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("Update posted", { exact: true })).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(update).first()).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());

  // 3. Add a follow-up.
  sheet = await newAction(page, "f", "Add follow-up");
  const followUp = `E2E Keyboard follow-up ${stamp}`;
  await tabTo(page, sheet.getByLabel("Next action"));
  await page.keyboard.type(followUp);
  await tabTo(page, sheet.getByRole("button", { name: "Add follow-up" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Added TSK-\d+/)).toBeVisible();
  await expect(sheet).toBeHidden();
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());

  // 4. Upload or link a document (a link: the file picker is a browser dialog).
  sheet = await newAction(page, "a", "Attach a document");
  await tabTo(page, sheet.getByRole("tab", { selected: true }));
  await page.keyboard.press("ArrowRight");
  await expect(
    sheet.getByRole("tab", { name: "Paste a link" }),
  ).toHaveAttribute("aria-selected", "true");
  await tabTo(page, sheet.getByLabel("Address"));
  await page.keyboard.type("https://example.edu/keyboard-proposal");
  await tabTo(page, sheet.getByLabel("Title"));
  await page.keyboard.type(`E2E Keyboard proposal ${stamp}`);
  await tabTo(page, sheet.getByRole("button", { name: "Attach link" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("Link attached", { exact: true })).toBeVisible();
  await expect(sheet).toBeHidden();
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());

  // 5. Log a communication, and 6. record a meeting outcome.
  for (const [letter, name, who] of [
    ["l", "Log communication", "Who did you contact?"],
    ["m", "Record meeting outcome", "Who did you meet with?"],
  ] as const) {
    sheet = await newAction(page, letter, name);
    // Not the action's name: a search for "log comm" would find the record.
    const subject = `E2E Keyboard ${letter === "l" ? "hours question" : "weekly sync"} ${stamp}`;
    const contact = sheet.getByRole("combobox", { name: who });
    await tabTo(page, contact);
    await page.keyboard.type(contactName);
    await page.keyboard.press("Enter");
    await expect(contact).toHaveValue(contactName);
    await tabTo(page, sheet.getByLabel("Subject and purpose"));
    await page.keyboard.type(subject);
    await tabTo(page, sheet.getByLabel("What happened"));
    await page.keyboard.type("Keyboard-only run: agreed to follow up.");
    await tabTo(
      page,
      sheet.getByRole("button", { name: new RegExp(`^${name}`) }),
    );
    await page.keyboard.press("Enter");
    await expect(page.getByText(/^Logged COM-\d+/).last()).toBeVisible();
    await expect(sheet).toBeHidden();
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    const { data } = await db
      .from("communications")
      .select("id")
      .eq("subject", subject);
    expect(data).toHaveLength(1);
  }

  // Everything landed against this member.
  const { data: initiative } = await db
    .from("initiatives")
    .select("id, originating_member_id")
    .eq("title", title)
    .single();
  expect(initiative!.originating_member_id).toBe(created.memberId);
  const { data: task } = await db
    .from("tasks")
    .select("initiative_id")
    .eq("title", followUp)
    .single();
  expect(task!.initiative_id).toBe(initiative!.id);
});

test("a sheet traps focus, Escape closes it and focus returns to +New", async ({
  page,
}) => {
  const email = demoEmail("e2e-keyboard-focus");
  await createActiveMember({
    email,
    fullName: `E2E Keyboard Focus ${unique("m").slice(2)}`,
    positionName: "Caucus Senator",
  });
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent("/communications")}`,
  );
  const newButton = page.getByRole("banner").getByRole("button", {
    name: /^New/,
  });
  await expect(newButton).toBeVisible();
  await tabTo(page, newButton);
  await page.keyboard.press("Enter");
  const menu = page.getByRole("dialog", { name: "New", exact: true });
  await expect(menu).toBeVisible();
  // Tab never leaves the open dialog.
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    expect(
      await menu.evaluate((el) => el.contains(document.activeElement)),
    ).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(newButton).toBeFocused();
});

test("with reduced motion the sheet and toasts do not animate", async ({
  page,
}) => {
  const email = demoEmail("e2e-keyboard-motion");
  await createActiveMember({
    email,
    fullName: `E2E Keyboard Motion ${unique("m").slice(2)}`,
    positionName: "Caucus Senator",
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent("/initiatives")}`,
  );
  const newButton = page.getByRole("banner").getByRole("button", {
    name: /^New/,
  });
  await newButton.click();
  const menu = page.getByRole("dialog", { name: "New", exact: true });
  await expect(menu).toBeVisible();
  const motion = await menu.evaluate((el) => {
    const style = getComputedStyle(el);
    const overlay = getComputedStyle(
      el.parentElement!.querySelector("[data-state]")!,
    );
    return {
      sheet: style.animationDuration,
      overlay: overlay.animationDuration,
      transition: style.transitionDuration,
    };
  });
  expect(motion.sheet).toBe("0s");
  expect(motion.overlay).toBe("0s");
  expect(motion.transition).toBe("0s");
  // And everywhere on the page: nothing is set to animate or transition for any time.
  const moving = await page.evaluate(() =>
    [...document.querySelectorAll("*")]
      .filter((el) => {
        const s = getComputedStyle(el);
        return (
          s.animationName !== "none" && parseFloat(s.animationDuration) > 0
        );
      })
      .map((el) => el.tagName),
  );
  expect(moving).toEqual([]);
});

test("a Finance request is made and an action logged by keyboard alone", async ({
  page,
}) => {
  await ensurePosition("E2E Keyboard Finance Leadership", "leadership", {
    group: "executive",
  });
  const email = demoEmail("e2e-keyboard-finance");
  await createActiveMember({
    email,
    fullName: `E2E Keyboard Finance ${unique("m").slice(2)}`,
    positionName: "E2E Keyboard Finance Leadership",
  });
  const stamp = unique("k").slice(2);
  const title = `E2E Keyboard finance ${stamp}`;
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent("/finance")}`,
  );
  await expect(
    page.getByRole("heading", { name: "Finance", exact: true }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");

  // The list's controls are all reachable by Tab, and the new-request sheet opens on Enter.
  await tabTo(page, page.getByRole("button", { name: "New request" }));
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "New finance request" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel("Title (required)")).toBeFocused();
  await page.keyboard.type(title);
  await tabTo(page, sheet.getByLabel("Description (required)"));
  await page.keyboard.type("Keyboard-only run: catering quote.");
  await tabTo(page, sheet.getByLabel("Requested amount (dollars) (required)"));
  await page.keyboard.type("250");
  await tabTo(page, sheet.getByRole("button", { name: "Create request" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/finance\/FIN-\d+$/);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.waitForLoadState("networkidle");

  await tabTo(page, page.getByRole("button", { name: "Add action" }).first());
  await page.keyboard.press("Enter");
  const action = page.getByRole("dialog", { name: "Add action" });
  await expect(action).toBeVisible();
  await tabTo(page, action.getByLabel("What happened (required)"));
  await page.keyboard.type(`Keyboard action ${stamp}`);
  await tabTo(page, action.getByRole("button", { name: "Add action" }));
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("actions-list")).toContainText(
    `Keyboard action ${stamp}`,
  );
  await expect(action).toBeHidden();
});

test("minutes are uploaded and an item accepted by keyboard alone", async ({
  page,
}) => {
  const stamp = unique("k").slice(2);
  const committeeName = `E2E Keyboard Minutes ${stamp}`;
  const committeeId = await ensureCommittee(
    committeeName,
    `e2e-keyboard-minutes-${stamp.toLowerCase()}`,
  );
  const email = demoEmail("e2e-keyboard-minutes");
  const fullName = `E2E Keyboard Minutes ${unique("m").slice(2)}`;
  const created = await createActiveMember({
    email,
    fullName,
    positionName: "Caucus Senator",
  });
  const db = admin();
  await db
    .from("committee_memberships")
    .insert({ committee_id: committeeId, member_id: created.memberId });
  // The shared AI switch may have been flipped by another spec.
  await db
    .from("settings")
    .update({ autofill_enabled: true, minutes_enabled: true })
    .eq("id", true);
  const task = `E2E Keyboard minutes task ${stamp}`;

  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(`/committees/${committeeId}?tab=minutes`)}`,
  );
  await expect(
    page.getByRole("heading", { level: 1, name: committeeName }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");

  // Upload page by link, then every field by Tab.
  await tabTo(page, page.getByRole("link", { name: "Upload minutes" }).first());
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { level: 1, name: "Upload minutes" }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("combobox", { name: /Committee/ })).toContainText(
    committeeName,
  );
  await tabTo(page, page.getByLabel(/Meeting date/));
  await page.keyboard.type("11/03/2026");
  await tabTo(page, page.getByLabel("Title", { exact: true }));
  await page.keyboard.type(`E2E Keyboard minutes ${stamp}`);
  await tabTo(page, page.getByRole("tab", { selected: true }));
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Paste text" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await tabTo(page, page.getByLabel("Minutes text"));
  await page.keyboard.type(
    `TASK: ${task} | ${fullName} | 2026-12-01 | Keyboard-only run.`,
  );
  await tabTo(page, page.getByRole("button", { name: "Find action items" }));
  await page.keyboard.press("Enter");

  // The review: Accept is reachable and works with Enter.
  await expect(page).toHaveURL(/\/minutes\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("suggestion")).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  await tabTo(page, page.getByRole("button", { name: `Accept ${task}` }));
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("decided")).toHaveCount(1);
  await expect(page.getByTestId("minutes-pending-count")).toHaveText(
    "0 to review",
  );
});
