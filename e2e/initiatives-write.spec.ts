import { expect as baseExpect, test } from "./helpers/test";
import { enforcesTiming, PERF } from "./helpers/perf";
import type { Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  unique,
} from "./helpers/supabase";

// Task 3.6. Every test signs in as a member created here, and works only on initiatives it
// made: seeded demo users and initiatives are shared with the other specs, which run in
// parallel (and concurrent sign-ins of one user clash).
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(90_000);

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function pick(page: Page, label: string, option: string) {
  await page.locator(":visible").getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function member(who: string, position: string) {
  const email = demoEmail(`e2e-write-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const { memberId } = await createActiveMember({
    email,
    fullName,
    positionName: position,
  });
  return { email, fullName, memberId };
}

async function memberId(email: string) {
  const { data } = await admin()
    .from("members")
    .select("id")
    .eq("email", email)
    .single();
  return data!.id;
}

/** An initiative inserted directly (the service role is trusted by the abandon guard). */
async function seedInitiative(title: string, originatorEmail: string) {
  const db = admin();
  const [status, category, originator] = await Promise.all([
    db
      .from("initiative_statuses")
      .select("id")
      .eq("label", "In Progress")
      .single(),
    db.from("categories").select("id").eq("label", "Other").single(),
    memberId(originatorEmail),
  ]);
  const { data } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title,
      description: "Created by an end-to-end test.",
      originating_member_id: originator,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      // System columns, which only the service role may set.
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id, ref")
    .single();
  return { id: data!.id, ref: data!.ref, originator };
}

test(
  "a Senator creates an initiative in under a minute, then completes it with an outcome",
  PERF,
  async ({ page }) => {
    const { email, fullName } = await member("creator", "Caucus Senator");
    const title = `E2E ${unique("Extend library hours")}`;

    await signIn(page, email, "/initiatives");
    const started = Date.now();
    await page.getByRole("link", { name: "New initiative" }).click();
    await expect(page).toHaveURL(/\/initiatives\/new$/);

    const form = page.locator("form:visible");
    await form.getByLabel("Title").fill(title);
    await form
      .getByLabel("Description and objectives")
      .fill(
        "Open the library until 2am in finals week; measured by door counts.",
      );
    // The originating member and lead default to me; status defaults to Proposed.
    await expect(form.getByRole("combobox", { name: "Lead" })).toHaveValue(
      fullName,
    );
    await expect(form.getByLabel("Originating member")).toHaveValue(fullName);
    await expect(form.getByRole("combobox", { name: "Status" })).toContainText(
      "Proposed",
    );
    await form.getByLabel("Target completion date").fill("12/15/2035");
    await form.getByLabel("Target completion date").blur();
    await pick(page, "Category", "Other");
    await form.getByRole("button", { name: "Create initiative" }).click();

    await expect(page).toHaveURL(/\/initiatives\/INI-\d+$/);
    await expect(
      page.getByRole("heading", { level: 1, name: title }),
    ).toBeVisible();
    if (enforcesTiming()) expect(Date.now() - started).toBeLessThan(60_000);

    const { data: row } = await admin()
      .from("initiatives")
      .select("id, originating_member_id, initiative_owners(role, member_id)")
      .eq("title", title)
      .single();
    const me = await memberId(email);
    expect(row?.originating_member_id).toBe(me);
    expect(row?.initiative_owners).toEqual([{ role: "lead", member_id: me }]);

    // Moving to Completed asks for an outcome and an explanation.
    await page.getByRole("link", { name: "Edit" }).click();
    await expect(page).toHaveURL(/\/edit$/);
    await pick(page, "Status", "Completed");
    await page.getByRole("button", { name: "Save initiative" }).click();
    // The message appears under the field (the form-level alert repeats the first one).
    await expect(
      page.locator("p[id$='-error']", {
        hasText: "Choose an outcome to complete it",
      }),
    ).toBeVisible();
    await expect(
      page.locator("p[id$='-error']", {
        hasText: "Explain the outcome to complete it",
      }),
    ).toBeVisible();

    await pick(page, "Outcome", "Successful");
    await page
      .getByLabel("Outcome explanation")
      .fill("Hours were extended for finals week.");
    await page.getByRole("button", { name: "Save initiative" }).click();
    await expect(page).toHaveURL(/\/initiatives\/INI-\d+$/);
    const outcome = page.getByTestId("initiative-outcome");
    await expect(outcome).toContainText("Successful");
    await expect(outcome).toContainText("Hours were extended for finals week.");
    // The status badge (a span), not the hidden native option a Select keeps for forms.
    await expect(
      page.locator('span:text-is("Completed")').first(),
    ).toBeVisible();
  },
);

test("abandoning needs a reason and leaves the record visible; a lead who did not start it cannot", async ({
  page,
}) => {
  const { email } = await member("lead", "Caucus Senator");
  const starter = await member("starter", "Caucus Senator");
  const own = await seedInitiative(`E2E ${unique("Own")}`, email);
  const theirs = await seedInitiative(`E2E ${unique("Theirs")}`, starter.email);
  await admin()
    .from("initiative_owners")
    .insert([
      { initiative_id: own.id, role: "lead", member_id: own.originator },
      { initiative_id: theirs.id, role: "lead", member_id: own.originator },
    ]);
  const task = {
    ref: "",
    initiative_id: own.id,
    owner_id: own.originator,
    created_by: own.originator,
    due_date: "2035-12-01",
  };
  await admin()
    .from("tasks")
    .insert([
      { ...task, title: "Book the room" },
      { ...task, title: "Print flyers" },
    ])
    .throwOnError();

  await signIn(page, email, `/initiatives/${own.ref}`);
  await page.getByRole("button", { name: "Abandon", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText("This cancels its 2 open next actions."),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Abandon initiative" }).click();
  await expect(
    dialog.getByText("Say briefly why this is being abandoned"),
  ).toBeVisible();

  await dialog.getByLabel("Reason").fill("The venue withdrew its support.");
  await dialog.getByRole("combobox", { name: "Outcome" }).click();
  await page
    .getByRole("option", { name: "Useful outcome despite discontinuing" })
    .click();
  await dialog.getByRole("button", { name: "Abandon initiative" }).click();

  // Still there, now Abandoned, with the reason; nothing left to abandon.
  await expect(
    page.locator('span:text-is("Abandoned / Discontinued")').first(),
  ).toBeVisible();
  const outcome = page.getByTestId("initiative-outcome");
  await expect(outcome).toContainText("The venue withdrew its support.");
  await expect(
    page.getByRole("button", { name: "Abandon", exact: true }),
  ).toHaveCount(0);
  const { data: row } = await admin()
    .from("initiatives")
    .select("closed_at, outcome_explanation, initiative_statuses(kind)")
    .eq("id", own.id)
    .single();
  expect(row?.initiative_statuses?.kind).toBe("discontinued");
  expect(row?.closed_at).not.toBeNull();
  const { data: tasks } = await admin()
    .from("tasks")
    .select("status")
    .eq("initiative_id", own.id);
  expect(tasks?.map((t) => t.status)).toEqual(["cancelled", "cancelled"]);

  // Leading someone else's initiative lets you edit it, not abandon it.
  await page.goto(`/initiatives/${theirs.ref}`);
  await expect(page.getByRole("link", { name: "Edit" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Abandon", exact: true }),
  ).toHaveCount(0);
});

test("Viewer and Executive tiers are not offered New initiative and cannot open the form", async ({
  page,
}) => {
  for (const [who, position] of [
    ["viewer", "SGA Advisor"],
    ["executive", "Treasurer"],
  ] as const) {
    const email = demoEmail(`e2e-${who}`);
    await createActiveMember({
      email,
      fullName: `E2E ${who}`,
      positionName: position,
    });
    await signIn(page, email, "/initiatives");
    await expect(
      page.getByRole("heading", { level: 1, name: "Initiatives" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "New initiative" }),
    ).toHaveCount(0);
    await page.goto("/initiatives/new");
    await expect(
      page.getByRole("heading", {
        name: "You don't have access to this page",
      }),
    ).toBeVisible();
  }
});
