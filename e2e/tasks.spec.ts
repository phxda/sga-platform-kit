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

test("a next action added on a contact page appears Upcoming, then Overdue after its due date", async ({
  page,
}) => {
  const db = admin();
  const { data: contact } = await db
    .from("contacts")
    .insert({ ref: "", full_name: `E2E ${unique("Taskee")}` })
    .select("id, ref")
    .single();
  const title = `E2E ${unique("Send the agenda")}`;

  await signIn(page, "chair.finance", `/contacts/${contact!.ref}`);
  await page.getByRole("button", { name: "Add next action" }).click();
  const form = page.getByRole("form", { name: "Add next action" });
  await form.getByLabel("Next action").fill(title);
  await form.getByLabel("Due date").fill("12/15/2035");
  await form.getByLabel("Due date").blur();
  await form.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(/^Added TSK-\d+\.$/)).toBeVisible();

  await page.goto("/calendar");
  await page.getByRole("tab", { name: "Lists" }).click();
  const upcoming = page.locator('[data-testid="tasks-upcoming"]:visible');
  await expect(upcoming).toContainText(title);

  // The day after the due date the same task is Overdue, not Upcoming.
  await db.from("tasks").update({ due_date: "2020-01-01" }).eq("title", title);
  await page.goto("/calendar");
  await page.getByRole("tab", { name: "Lists" }).click();
  const overdue = page.locator('[data-testid="tasks-overdue"]:visible');
  await expect(overdue).toContainText(title);
  await expect(overdue).toContainText("Overdue");
  // The list itself is absent when nothing at all is upcoming.
  await expect(
    page.locator('[data-testid="tasks-upcoming"]:visible').getByText(title),
  ).toHaveCount(0);

  // Mark it done: it moves to Completed.
  await overdue.getByRole("button", { name: `Mark done: ${title}` }).click();
  await expect(
    page.locator('[data-testid="tasks-completed"]:visible'),
  ).toContainText(title);
});
