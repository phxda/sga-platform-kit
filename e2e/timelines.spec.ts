import { expect as baseExpect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import { admin, unique } from "./helpers/supabase";

// Signs in as a demo user no other spec uses. A cold dev server compiles each route on first visit.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(90_000);

async function signIn(page: Page, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent("seed.senator.ksas@demo.sga.test")}&next=${encodeURIComponent(next)}`,
  );
}

const timeline = (page: Page) =>
  page.locator('[data-testid="communication-history"]:visible');

test("Dining Services shows its full history with responsible members and follow-up states, no record opened", async ({
  page,
}) => {
  const db = admin();
  const { data: dep } = await db
    .from("departments")
    .select("id, ref")
    .eq("name", "Dining Services")
    .single();
  const { data: vp } = await db
    .from("members")
    .select("id")
    .eq("email", "seed.vp@demo.sga.test")
    .single();
  const [{ data: channel }, { data: status }] = await Promise.all([
    db
      .from("communication_channels")
      .select("id")
      .eq("label", "Email")
      .single(),
    db
      .from("communication_statuses")
      .select("id")
      .eq("is_default", true)
      .single(),
  ]);
  const { data: contact } = await db
    .from("contacts")
    .insert({
      ref: "",
      full_name: `E2E ${unique("Timeline")}`,
      department_id: dep!.id,
    })
    .select("id")
    .single();
  const subject = `E2E ${unique("overdue follow-up")}`;
  const { data: comm, error } = await db
    .from("communications")
    .insert({
      ref: "",
      contact_id: contact!.id,
      department_id: dep!.id,
      occurred_at: "2026-10-20T15:00:00Z",
      responsible_member_id: vp!.id,
      channel_id: channel!.id,
      status_id: status!.id,
      subject,
      summary: "Asked for the allergen labels",
    })
    .select("id, ref")
    .single();
  if (error) throw error;
  const { error: taskError } = await db.from("tasks").insert({
    ref: "",
    title: "E2E chase the labels",
    owner_id: vp!.id,
    created_by: vp!.id,
    communication_id: comm!.id,
    due_date: "2026-10-22",
  });
  if (taskError) throw taskError;

  await signIn(page, `/departments/${dep!.ref}`);
  const list = timeline(page);
  await expect(list).toBeVisible();

  // The four demo communications, oldest first, each readable in place.
  const { data: seeded } = await db
    .from("communications")
    .select("ref")
    .eq("department_id", dep!.id)
    .neq("subject", subject)
    // Seeded rows have no author; other specs log with this department at the same time.
    .is("created_by", null)
    .order("occurred_at", { ascending: true });
  const refs = (seeded ?? []).map((r) => r.ref);
  expect(refs).toHaveLength(4);
  for (const ref of refs) {
    const entry = list.locator('[data-testid="timeline-entry"]', {
      hasText: ref,
    });
    await expect(entry).toContainText("Email");
    await expect(entry).toContainText("Avery Quinn");
    await expect(entry).toContainText("Awaiting response");
    await expect(entry).toContainText("No follow-up");
    await expect(
      entry.getByRole("link", { name: ref }).first(),
    ).toHaveAttribute("href", `/communications/${ref}`);
  }
  const text = await list.innerText();
  const order = refs.map((r) => text.indexOf(r));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(text).toMatch(/[A-Z][a-z]{2} \d{1,2}, 2026/);

  // A follow-up that is past due shows as words, with the responsible member.
  const overdue = list.locator('[data-testid="timeline-entry"]', {
    hasText: subject,
  });
  await expect(overdue).toContainText("Follow-up overdue, due Oct 22");
  await expect(overdue).toContainText("Asked for the allergen labels");
  await expect(overdue).toContainText("Jordan Reyes");
  // Still on the department page: nothing was opened.
  await expect(page).toHaveURL(new RegExp(`/departments/${dep!.ref}`));

  // 375px: no sideways scroll.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(timeline(page)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
