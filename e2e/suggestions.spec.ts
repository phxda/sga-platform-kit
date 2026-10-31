import { expect as baseExpect, test } from "./helpers/test";
import type { Locator, Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  unique,
} from "./helpers/supabase";

// Task 3.13, related-record suggestions in the log form. Each test signs in as a member
// created here; the demo dining initiative and Dining Services contacts are read-only. The
// communications the tests log are removed by e2e/helpers/cleanup.ts (they belong to the
// test member).
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

async function openLogForm(page: Page, who: string) {
  const email = demoEmail(`e2e-sugg-${who}`);
  await createActiveMember({
    email,
    fullName: `E2E ${who} ${unique("m").slice(2)}`,
    positionName: "Caucus Senator",
  });
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent("/communications")}`,
  );
  await page
    .getByRole("main")
    .getByRole("button", { name: "Log communication" })
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: "Log communication" });
  await expect(sheet).toBeVisible();
  return sheet;
}

const suggestions = (sheet: Locator) =>
  sheet.locator('[data-testid="suggestions"]:visible');

test("logging an email about dining hours suggests the dining initiative, never blocks the form, and one tap links it", async ({
  page,
}) => {
  const db = admin();
  const { data: dining } = await db
    .from("initiatives")
    .select("id, ref")
    .eq("title", "Dining hall allergen labels")
    .single();

  const sheet = await openLogForm(page, "dining");
  await sheet
    .getByRole("combobox", { name: /Who did you contact/ })
    .fill("Dev Holm");
  await sheet.getByRole("option", { name: /Dev Holm.*Dining/ }).click();

  // The lookup runs after typing stops; while it loads the form keeps taking input.
  await sheet.getByLabel("Subject and purpose").fill("Dining hours");
  await expect(
    sheet.locator('[data-testid="suggestions-skeleton"]:visible'),
  ).toBeVisible();
  await sheet
    .getByLabel("What happened")
    .fill("Asked when the dining halls will extend their weekend hours.");
  await expect(sheet.getByLabel("What happened")).toHaveValue(
    "Asked when the dining halls will extend their weekend hours.",
  );
  await expect(sheet.getByLabel("Subject and purpose")).toHaveValue(
    "Dining hours",
  );

  const list = suggestions(sheet);
  const row = list
    .getByTestId("suggestion")
    .filter({ hasText: "Dining hall allergen labels" })
    .first();
  await expect(row).toBeVisible();
  await expect(row).toContainText(dining!.ref);
  await expect(row).toContainText("Proposed");
  // An earlier communication about the same thing is offered too.
  await expect(list).toContainText("Dining hours during finals");
  await expect(row).toHaveAttribute("data-linked", "false");

  // One tap links it: it joins "Linked to" and is marked in the list.
  await row.getByRole("button", { name: `Link ${dining!.ref}` }).click();
  await expect(row).toHaveAttribute("data-linked", "true");
  await expect(row.getByTestId("suggestion-linked")).toBeVisible();
  await expect(
    sheet.getByRole("button", { name: `Unlink ${dining!.ref}` }),
  ).toBeVisible();

  // The link is saved with the communication.
  await sheet.getByRole("button", { name: /^Log communication/ }).click();
  const toast = page.getByText(/^Logged COM-\d+/);
  await expect(toast).toBeVisible();
  const ref = (await toast.innerText()).replace("Logged ", "").trim();
  const { data: com } = await db
    .from("communications")
    .select("id")
    .eq("ref", ref)
    .single();
  const { data: links } = await db
    .from("record_links")
    .select("a_type, a_id, b_type, b_id")
    .eq("a_type", "initiative")
    .eq("a_id", dining!.id)
    .eq("b_type", "communication")
    .eq("b_id", com!.id);
  expect(links).toHaveLength(1);
});

test("suggestions fit on a phone: no sideways scroll at 375px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const sheet = await openLogForm(page, "phone");
  await sheet.getByLabel("Subject and purpose").fill("Dining hours");
  await expect(
    suggestions(sheet).getByTestId("suggestion").first(),
  ).toBeVisible();
  const overflow = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')!;
    return {
      page: document.documentElement.scrollWidth - window.innerWidth,
      dialog: dialog.scrollWidth - dialog.clientWidth,
    };
  });
  expect(overflow.page).toBeLessThanOrEqual(0);
  expect(overflow.dialog).toBeLessThanOrEqual(0);
});
