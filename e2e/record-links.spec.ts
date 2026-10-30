import { expect as baseExpect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import { admin, unique } from "./helpers/supabase";

// Signs in as a demo user no other spec uses (concurrent sign-ins of one user clash).
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(90_000);

async function signIn(page: Page, who: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(`seed.${who}@demo.sga.test`)}&next=${encodeURIComponent(next)}`,
  );
}

const linked = (page: Page) =>
  page.locator('[data-testid="linked-records"]:visible');

test("linking from either side shows on both pages; removing removes both", async ({
  page,
}) => {
  const db = admin();
  const { data: dep } = await db
    .from("departments")
    .insert({ ref: "", name: `E2E ${unique("Linkdept")}`, kind: "office" })
    .select("id, ref, name")
    .single();
  const { data: contact } = await db
    .from("contacts")
    .insert({ ref: "", full_name: `E2E ${unique("Linkee")}` })
    .select("id, ref, full_name")
    .single();
  const { data: other } = await db
    .from("contacts")
    .insert({ ref: "", full_name: `E2E ${unique("Second")}` })
    .select("id, ref, full_name")
    .single();

  // From the contact: pick the department by pasting its ID.
  await signIn(page, "treasurer", `/contacts/${contact!.ref}`);
  await page.getByRole("button", { name: "Link records" }).click();
  const dialog = page.getByRole("dialog", { name: "Link records" });
  await dialog.getByLabel("Search by title or paste an ID").fill(dep!.ref);
  await expect(dialog.getByText(dep!.name)).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Link / })).toHaveCount(1);
  await dialog.getByRole("button", { name: `Link ${dep!.name}` }).click();
  await expect(dialog).toBeHidden();
  await expect(linked(page)).toContainText(dep!.name);
  await expect(linked(page)).toContainText(dep!.ref);

  // The department page shows the contact without anything done there.
  await page.goto(`/departments/${dep!.ref}`);
  await expect(linked(page)).toContainText(contact!.full_name);

  // From the department: a type filter and title search find the second contact.
  await page.getByRole("button", { name: "Link records" }).click();
  const picker = page.getByRole("dialog", { name: "Link records" });
  await picker.getByLabel("Record type").click();
  await page.getByRole("option", { name: "Contact" }).click();
  await picker
    .getByLabel("Search by title or paste an ID")
    .fill(other!.full_name);
  await expect(
    picker.getByRole("button", { name: `Link ${other!.full_name}` }),
  ).toBeVisible();
  // The contact already linked shows as unavailable, not as a duplicate to add.
  await picker
    .getByLabel("Search by title or paste an ID")
    .fill(contact!.full_name);
  await expect(
    picker.getByRole("button", {
      name: `Already linked ${contact!.full_name}`,
    }),
  ).toBeDisabled();
  await picker
    .getByLabel("Search by title or paste an ID")
    .fill(other!.full_name);
  await picker
    .getByRole("button", { name: `Link ${other!.full_name}` })
    .click();
  await expect(picker).toBeHidden();
  await expect(linked(page)).toContainText(other!.full_name);

  await page.goto(`/contacts/${other!.ref}`);
  await expect(linked(page)).toContainText(dep!.name);

  // Remove from the department page; the link is gone from the contact page as well.
  await page.goto(`/departments/${dep!.ref}`);
  await page
    .getByRole("button", { name: `Remove link to ${contact!.full_name}` })
    .click();
  await expect(linked(page)).not.toContainText(contact!.full_name);
  await expect(linked(page)).toContainText(other!.full_name);
  await page.goto(`/contacts/${contact!.ref}`);
  await expect(
    page.getByText("Nothing linked yet").and(page.locator(":visible")),
  ).toBeVisible();

  const { count } = await db
    .from("record_links")
    .select("id", { count: "exact", head: true })
    .eq("a_id", contact!.id);
  expect(count).toBe(0);
});
