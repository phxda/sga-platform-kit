import { expect as baseExpect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import { admin, unique } from "./helpers/supabase";

// Signs in as a demo user no other spec uses (concurrent sign-ins of one user clash).
const expect = baseExpect.configure({ timeout: 15_000 });
// In order: both tests sign in as the same demo user.
test.describe.configure({ mode: "default" });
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

test("on a slow connection the next-action list never disagrees with its messages, and each write renders the page once", async ({
  page,
}) => {
  const db = admin();
  const { data: member } = await db
    .from("members")
    .select("id")
    .eq("email", "seed.chair.finance@demo.sga.test")
    .single();
  const [{ data: status }, { data: category }] = await Promise.all([
    db
      .from("initiative_statuses")
      .select("id")
      .eq("label", "In Progress")
      .single(),
    db.from("categories").select("id").eq("label", "Other").single(),
  ]);
  const { data: initiative } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title: `E2E ${unique("Slow list")}`,
      description: "Created by an end-to-end test.",
      originating_member_id: member!.id,
      category_id: category!.id,
      status_id: status!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("ref")
    .single();
  const path = `/initiatives/${initiative!.ref}`;
  const title = `E2E ${unique("Book the room")}`;

  await signIn(page, "chair.finance", path);
  const add = page.getByRole("button", { name: "Add next action" });
  await expect(add).toBeVisible();
  await expect(page.getByText(/^No open next actions/)).toBeVisible();

  // Every write takes an extra second. Count page renders: the write's own response, and any
  // separate request for the same page.
  const renders: string[] = [];
  await page.route(`**${path}*`, async (route) => {
    const request = route.request();
    const headers = request.headers();
    if (headers["next-action"]) {
      renders.push("write");
      await new Promise((resolve) => setTimeout(resolve, 1000));
    } else if (headers["rsc"] && !headers["next-router-prefetch"])
      renders.push("extra");
    await route.continue();
  });
  // Look for a contradiction after every change to the page.
  await page.evaluate((title) => {
    const seen: string[] = [];
    Object.assign(window, { contradictions: seen });
    new MutationObserver(() => {
      const text = document.body.innerText;
      const open = document.querySelector<HTMLInputElement>(
        `input[aria-label="Mark done: ${title}"]`,
      );
      if (/Added TSK-\d+/.test(text) && !text.includes(title))
        seen.push("added, but not in the list");
      if (/TSK-\d+ done/.test(text) && open) seen.push("done, but unticked");
    }).observe(document.body, { childList: true, subtree: true });
  }, title);

  await add.click();
  const form = page.getByRole("form", { name: "Add next action" });
  await form.getByLabel("Next action").fill(title);
  await form.getByLabel("Due date").fill("12/15/2035");
  await form.getByLabel("Due date").blur();
  await form.getByRole("button", { name: "Add", exact: true }).dblclick();
  const box = page.getByRole("checkbox", { name: `Mark done: ${title}` });
  // In the list before the server has answered.
  await expect(box).toBeVisible({ timeout: 900 });
  await expect(page.getByText(/^Added TSK-\d+\.$/)).toBeVisible();
  expect(renders).toEqual(["write"]);
  const { count } = await db
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("title", title);
  expect(count).toBe(1);

  await box.click();
  await expect(page.getByText("0 open, 1 done")).toBeVisible({ timeout: 900 });
  await expect(page.getByText(/^TSK-\d+ done$/).first()).toBeVisible();
  expect(renders).toEqual(["write", "write"]);
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(box).toBeVisible();
  await expect(box).toBeEnabled();
  expect(renders).toEqual(["write", "write", "write"]);

  // A failed write puts the item back and says so.
  await page.unroute(`**${path}*`);
  await page.route(`**${path}*`, (route) =>
    route.request().headers()["next-action"] ? route.abort() : route.continue(),
  );
  await box.click();
  await expect(page.getByText(/Nothing was changed; try again/)).toBeVisible();
  await expect(box).toBeVisible();
  await expect(box).not.toBeChecked();

  expect(
    await page.evaluate(
      () => (window as unknown as { contradictions: string[] }).contradictions,
    ),
  ).toEqual([]);
});

test("a next action added on a contact, an archived contact or a department stays on that record", async ({
  page,
}) => {
  const db = admin();
  const seed = async (archived: boolean) => {
    const { data } = await db
      .from("contacts")
      .insert({
        ref: "",
        full_name: `E2E ${unique("Taskee")}`,
        is_archived: archived,
      })
      .select("ref")
      .single();
    return `/contacts/${data!.ref}`;
  };
  const { data: department } = await db
    .from("departments")
    .insert({ ref: "", name: `E2E ${unique("Office")}` })
    .select("ref")
    .single();
  const paths = [
    await seed(false),
    await seed(true),
    `/departments/${department!.ref}`,
  ];
  await signIn(page, "chair.finance", paths[0]);
  for (const path of paths) {
    await page.goto(path);
    const title = `E2E ${unique("Ask about hours")}`;
    await page.getByRole("button", { name: "Add next action" }).click();
    const form = page.getByRole("form", { name: "Add next action" });
    await form.getByLabel("Next action").fill(title);
    await form.getByLabel("Due date").fill("12/15/2035");
    await form.getByLabel("Due date").blur();
    await form.getByRole("button", { name: "Add", exact: true }).click();
    const box = page.getByRole("checkbox", { name: `Mark done: ${title}` });
    await expect(page.getByText(/^Added TSK-\d+\.$/)).toBeVisible();
    await page.reload();
    await expect(box).toBeVisible();
  }
  // +New on the department's page links it too, and the member's own list says where it is from.
  const title = `E2E ${unique("From the sheet")}`;
  await page.getByRole("banner").getByRole("button", { name: /^New/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Add follow-up/ })
    .click();
  const sheet = page.getByRole("dialog", { name: "Add follow-up" });
  await sheet.getByLabel("Next action").fill(title);
  await sheet.getByRole("button", { name: "Add follow-up" }).click();
  await expect(
    page.getByRole("checkbox", { name: `Mark done: ${title}` }),
  ).toBeVisible();
  await page.goto("/calendar");
  await page.getByRole("tab", { name: "Lists" }).click();
  await expect(
    page
      .getByTestId("task-item")
      .filter({ hasText: title })
      .getByRole("link", { name: department!.ref }),
  ).toBeVisible();
});
