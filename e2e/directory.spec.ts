import { expect as baseExpect, test } from "./helpers/test";
import { enforcesTiming, PERF } from "./helpers/perf";
import type { Page } from "@playwright/test";
import { admin, unique } from "./helpers/supabase";

// Each test signs in as a demo user no other spec uses (concurrent sign-ins of one user clash).
// A cold dev server compiles each route on first visit.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(90_000);

async function signIn(page: Page, who: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(`seed.${who}@demo.sga.test`)}&next=${encodeURIComponent(next)}`,
  );
}

async function memberId(who: string) {
  const { data } = await admin()
    .from("members")
    .select("id")
    .eq("email", `seed.${who}@demo.sga.test`)
    .single();
  return data!.id;
}

/** Logs a communication straight into the database (the communications UI is task 3.9). */
async function logCommunication(contactId: string, occurredAt: string) {
  const db = admin();
  const [{ data: channel }, { data: status }] = await Promise.all([
    db
      .from("communication_channels")
      .select("id")
      .eq("is_default", true)
      .single(),
    db
      .from("communication_statuses")
      .select("id")
      .eq("is_default", true)
      .single(),
  ]);
  const { data, error } = await db
    .from("communications")
    .insert({
      ref: "",
      contact_id: contactId,
      occurred_at: occurredAt,
      responsible_member_id: await memberId("vp"),
      channel_id: channel!.id,
      status_id: status!.id,
      subject: "E2E check-in",
      summary: "Talked about dining hours",
      questions_raised: "Can the dining hall open earlier?",
    })
    .select("id, ref")
    .single();
  if (error) throw error;
  return data;
}

test("adding a contact takes under 20 seconds", PERF, async ({ page }) => {
  const name = `E2E ${unique("Ada")}`;
  await signIn(page, "comms", "/contacts");
  await expect(
    page.getByRole("heading", { name: "Contacts and Departments" }),
  ).toBeVisible();

  const started = Date.now();
  await page.getByRole("link", { name: "Add contact" }).click();
  await page.getByLabel("Name (required)").fill(name);
  await page.locator('input[name="title"]:visible').fill("Director of Dining");
  await page.getByLabel("Email").fill(`${unique("ada")}@jhu.example.edu`);
  await page.getByLabel("Subject areas").fill("dining, housing");
  await page.getByRole("button", { name: /Add contact/ }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({
    timeout: 15_000,
  });
  const elapsed = Date.now() - started;
  if (enforcesTiming()) expect(elapsed).toBeLessThan(20_000);

  await expect(
    page.getByText("Director of Dining").and(page.locator(":visible")),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="last-interaction"]:visible'),
  ).toHaveText("No interactions yet");
});

test("last interaction updates when a communication is logged; history and open items show", async ({
  page,
}) => {
  const db = admin();
  const { data: dep } = await db
    .from("departments")
    .insert({ ref: "", name: `E2E ${unique("Dining")}`, kind: "office" })
    .select("id, ref, name")
    .single();
  const { data: contact } = await db
    .from("contacts")
    .insert({
      ref: "",
      full_name: `E2E ${unique("Lee")}`,
      department_id: dep!.id,
      email: `${unique("lee")}@jhu.example.edu`,
    })
    .select("id, ref, full_name")
    .single();

  await signIn(page, "chair.academic", `/contacts/${contact!.ref}`);
  await expect(
    page.locator('[data-testid="last-interaction"]:visible'),
  ).toHaveText("No interactions yet");

  const com = await logCommunication(contact!.id, "2026-04-14T15:00:00Z");
  await page.reload();
  await expect(
    page.locator('[data-testid="last-interaction"]:visible'),
  ).toContainText("Apr 14, 2026");
  await expect(
    page.locator('[data-testid="communication-history"]:visible'),
  ).toContainText(com.ref);
  await expect(
    page
      .getByText("Can the dining hall open earlier?")
      .and(page.locator(":visible")),
  ).toBeVisible();

  await logCommunication(contact!.id, "2026-06-02T15:00:00Z");
  await page.reload();
  await expect(
    page.locator('[data-testid="last-interaction"]:visible'),
  ).toContainText("Jun 2, 2026");

  // The department takes the same date, and lists the contact.
  await page.goto(`/departments/${dep!.ref}`);
  await expect(
    page.locator('[data-testid="last-interaction"]:visible'),
  ).toContainText("Jun 2, 2026");
  await expect(
    page.getByRole("link", { name: contact!.full_name }),
  ).toBeVisible();
});

test("directory search, filters and relationship owners", async ({ page }) => {
  const db = admin();
  const suffix = unique("Quad");
  const { data: dep } = await db
    .from("departments")
    .insert({
      ref: "",
      name: `E2E ${suffix}`,
      kind: "student_organization",
      subject_areas: ["e2e-topic"],
    })
    .select("id, ref, name")
    .single();
  const { data: contact } = await db
    .from("contacts")
    .insert({
      ref: "",
      full_name: `E2E ${suffix} Person`,
      department_id: dep!.id,
      subject_areas: ["e2e-topic"],
      phone: "410-555-0100",
    })
    .select("id, ref, full_name")
    .single();

  await signIn(page, "chair.civic", "/contacts");
  await page.getByRole("searchbox", { name: "Search" }).fill(suffix);
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(
    page.getByRole("link", { name: contact!.full_name }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Departments and organizations" })
    .click();
  await page.getByRole("searchbox", { name: "Search" }).fill(suffix);
  await page.getByLabel("Type").selectOption("student_organization");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("link", { name: dep!.name })).toBeVisible();

  // Assign a relationship owner with a role label on the department; the contact shows it too.
  await page.getByRole("link", { name: dep!.name }).click();
  await page.getByRole("combobox", { name: "Member" }).click();
  await page.getByRole("option").first().click();
  await page.getByLabel("Role").fill("Student Services Liaison");
  await page.getByRole("button", { name: "Assign owner" }).click();
  await expect(
    page.locator('[data-testid="relationship-owners"]:visible'),
  ).toContainText("Student Services Liaison");
  await page.goto(`/contacts/${contact!.ref}`);
  await expect(
    page.locator('[data-testid="relationship-owners"]:visible'),
  ).toContainText("through the department");
  await expect(page.getByRole("button", { name: "Copy phone" })).toBeVisible();
});

test("a Viewer reads the directory but cannot add", async ({ page }) => {
  await signIn(page, "leed", "/contacts");
  await expect(
    page.getByRole("heading", { name: "Contacts and Departments" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Add contact" })).toHaveCount(0);
  await page.goto("/contacts/new");
  await expect(
    page
      .getByText("You don't have access to this page")
      .and(page.locator(":visible")),
  ).toBeVisible();
});

test("add a department, edit a contact, archive and restore", async ({
  page,
}) => {
  const depName = `E2E ${unique("Office")}`;
  await signIn(page, "vicechair.services", "/departments/new");
  await page.getByLabel("Name (required)").fill(depName);
  await page.getByLabel("Subject areas").fill("e2e-edit");
  await page.getByRole("button", { name: /Add department/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: depName }),
  ).toBeVisible({ timeout: 15_000 });

  const db = admin();
  const { data: contact } = await db
    .from("contacts")
    .insert({ ref: "", full_name: `E2E ${unique("Edit")}` })
    .select("ref, full_name")
    .single();
  await page.goto(`/contacts/${contact!.ref}/edit`);
  await page.locator('input[name="title"]:visible').fill("Associate Dean");
  await page.getByRole("button", { name: /Save contact/ }).click();
  await expect(
    page.getByText("Associate Dean").and(page.locator(":visible")),
  ).toBeVisible({
    timeout: 15_000,
  });

  await page.getByRole("button", { name: "Archive" }).click();
  await expect(
    page.getByText("Archived", { exact: true }).and(page.locator(":visible")),
  ).toBeVisible();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("button", { name: "Archive" })).toBeVisible();
});
