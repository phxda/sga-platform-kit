import { expect as baseExpect, test } from "./helpers/test";
import { enforcesTiming, PERF } from "./helpers/perf";
import type { Locator, Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  unique,
} from "./helpers/supabase";

// Task 3.7, the initiative page. Every test signs in as members created here (demo users
// are all taken by other specs, and concurrent sign-ins of one user clash). Initiatives and
// custom fields are named "E2E ..." so e2e/helpers/cleanup.ts removes them, with their
// updates, blockers, tasks, links and history.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, position: string) {
  const email = demoEmail(`e2e-page-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const { memberId } = await createActiveMember({
    email,
    fullName,
    positionName: position,
  });
  return { email, fullName, memberId };
}

/** An initiative inserted directly (the service role is trusted by the abandon guard). */
async function seedInitiative(title: string, originatorId: string) {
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
      title,
      description: "Created by an end-to-end test.",
      originating_member_id: originatorId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id, ref")
    .single();
  await db
    .from("initiative_owners")
    .insert({ initiative_id: data!.id, role: "lead", member_id: originatorId });
  return { id: data!.id, ref: data!.ref };
}

const visible = (page: Page) => page.locator(":visible");

/** Opens the in-place editor for a field; returns the editor form. */
async function edit(page: Page, label: string): Promise<Locator> {
  await visible(page)
    .getByRole("button", { name: new RegExp(`^Edit ${label}:`) })
    .click();
  const form = page.getByRole("form", { name: `Edit ${label}` });
  await expect(form).toBeVisible();
  return form;
}

async function save(form: Locator) {
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toHaveCount(0);
}

async function choose(
  page: Page,
  scope: Locator,
  label: string,
  option: string,
) {
  await scope.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test(
  "a Senator posts a routine update in under 30 seconds, and the changelog says so",
  PERF,
  async ({ page }) => {
    const me = await member("poster", "Caucus Senator");
    const initiative = await seedInitiative(
      `E2E ${unique("Brody hours")}`,
      me.memberId,
    );
    await signIn(page, me.email, `/initiatives/${initiative.ref}`);

    const composer = page.getByRole("region", { name: "Post update" });
    await expect(composer.getByRole("combobox", { name: "Status" })).toHaveText(
      "In Progress",
    );
    const text = `Met the library; they agree if security is funded. ${unique("u")}`;

    const started = Date.now();
    await composer.getByLabel("What changed?").fill(text);
    await choose(page, composer, "Status", "Requires Attention");
    await composer.getByRole("button", { name: /^Post update/ }).click();
    await expect(page.getByTestId("progress-summary")).toContainText(text);
    if (enforcesTiming()) expect(Date.now() - started).toBeLessThan(30_000);

    // Saved in one step: the update, its status change and the new summary.
    const { data: row } = await admin()
      .from("initiatives")
      .select(
        "progress_summary, initiative_statuses(label), progress_updates(body, author_id, status_id)",
      )
      .eq("id", initiative.id)
      .single();
    expect(row?.progress_summary).toBe(text);
    expect(row?.initiative_statuses?.label).toBe("Requires Attention");
    expect(row?.progress_updates).toHaveLength(1);
    expect(row?.progress_updates[0].author_id).toBe(me.memberId);
    expect(row?.progress_updates[0].status_id).not.toBeNull();

    // The composer is ready for the next one; the update is the last (latest) entry on the oldest-first timeline.
    await expect(composer.getByLabel("What changed?")).toHaveValue("");
    await expect(page.getByTestId("activity-update").last()).toContainText(
      text,
    );
    await expect(page.getByTestId("initiative-summary")).toContainText(
      "Last update today",
    );

    // An update can carry a next action, which lands on the list with its owner and date.
    await composer.getByLabel("What changed?").fill("Survey drafted.");
    await composer.getByRole("checkbox", { name: "Add a next action" }).click();
    await composer
      .getByRole("textbox", { name: "Next action" })
      .fill("E2E Send the survey");
    await composer.getByLabel("Due date").fill("12/1/2035");
    await composer.getByLabel("Due date").blur();
    await composer.getByRole("button", { name: /^Post update/ }).click();
    const actions = page.getByRole("region", { name: "Next actions" });
    await expect(actions.getByTestId("next-action")).toContainText(
      "E2E Send the survey",
    );
    await expect(actions.getByTestId("next-action")).toContainText(me.fullName);
    await expect(actions.getByTestId("next-action")).toContainText(
      "Sat, Dec 1",
    );

    // The changelog reads in plain language, from the audit log.
    await page.getByRole("tab", { name: "Changelog" }).click();
    await expect(page.getByTestId("changelog")).toContainText(
      `${me.fullName} changed status from In Progress to Requires Attention`,
    );
    await expect(page.getByTestId("changelog")).toContainText(
      `${me.fullName} added the progress summary`,
    );
  },
);

test("every initiative field is visible and editable in place", async ({
  page,
}) => {
  const me = await member("editor", "Caucus Senator");
  const initiative = await seedInitiative(
    `E2E ${unique("Allergen labels")}`,
    me.memberId,
  );
  const fieldLabel = `E2E Budget line ${unique("f").slice(2)}`;
  await admin()
    .from("custom_field_defs")
    .insert({
      entity: "initiative",
      key: fieldLabel.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
      label: fieldLabel,
      field_type: "short_text",
    });
  await signIn(page, me.email, `/initiatives/${initiative.ref}`);

  // Title, with Undo.
  const newTitle = `E2E ${unique("Allergen labels in every dining hall")}`;
  let form = await edit(page, "title");
  await form.getByLabel("Title").fill(newTitle);
  await save(form);
  await expect(
    page.getByRole("heading", { level: 1, name: newTitle }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect(
    page.getByRole("heading", { level: 1, name: /Allergen labels-/ }),
  ).toBeVisible();
  form = await edit(page, "title");
  await form.getByLabel("Title").fill(newTitle);
  await save(form);
  await expect(
    page.getByRole("heading", { level: 1, name: newTitle }),
  ).toBeVisible();

  // Prose fields.
  const prose: [string, string][] = [
    ["description and objectives", "Label all allergens by spring break."],
    ["progress summary", "Dining agreed to a pilot."],
    ["notes", "Dining prefers email."],
    ["lessons learned", "Start with one hall."],
    ["handoff notes", "Ask for the vendor contact."],
  ];
  for (const [label, value] of prose) {
    form = await edit(page, label);
    await form.getByRole("textbox").fill(value);
    await save(form);
    await expect(
      visible(page).getByRole("button", {
        name: new RegExp(`^Edit ${label}:`),
      }),
    ).toContainText(value);
  }

  // Category, owners, dates and the custom field.
  form = await edit(page, "category");
  await choose(page, form, "Category", "Finance");
  await save(form);
  await expect(
    visible(page).getByRole("button", { name: /^Edit category:/ }),
  ).toContainText("Finance");

  form = await edit(page, "supporting members and committees");
  await form
    .getByRole("combobox", { name: "Add a supporter" })
    .fill("Student Services");
  await page.getByRole("option", { name: "Student Services" }).click();
  await save(form);
  await expect(
    visible(page).getByRole("button", {
      name: /^Edit supporting members and committees:/,
    }),
  ).toContainText("Student Services");
  await expect(page.getByTestId("initiative-summary")).toContainText(
    "supported by Student Services",
  );

  form = await edit(page, "start date");
  await form.getByLabel("Start date").fill("11/2/2026");
  await form.getByLabel("Start date").blur();
  await save(form);
  form = await edit(page, "target completion date");
  await form.getByLabel("Target completion date").fill("3/1/2036");
  await form.getByLabel("Target completion date").blur();
  await save(form);
  await expect(
    visible(page).getByRole("button", {
      name: /^Edit target completion date:/,
    }),
  ).toContainText("Mar 1, 2036");

  form = await edit(page, fieldLabel);
  await form.getByLabel(fieldLabel).fill("Dining services");
  await save(form);
  await expect(
    visible(page).getByRole("button", {
      name: new RegExp(`^Edit ${fieldLabel}:`),
    }),
  ).toContainText("Dining services");

  // Blockers and support needed, flagged for Leadership.
  const blockers = page.getByRole("region", {
    name: "Blockers and support needed",
  });
  await blockers.getByRole("button", { name: "Add blocker" }).click();
  await blockers
    .getByLabel("What is in the way?")
    .fill("The vendor has no data.");
  await blockers.getByLabel("Support needed").fill("Leadership to ask Dining.");
  await blockers
    .getByRole("checkbox", { name: "Needs Leadership attention" })
    .click();
  await blockers.getByRole("button", { name: "Add blocker" }).click();
  await expect(blockers.getByTestId("blocker")).toContainText(
    "Needs Leadership attention",
  );
  await expect(blockers.getByTestId("blocker")).toContainText(
    "The vendor has no data.",
  );

  // Status: completing asks for the outcome and explanation.
  form = await edit(page, "status");
  await choose(page, form, "Status", "Completed");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(
    form.getByText("Choose an outcome to complete it").first(),
  ).toBeVisible();
  await choose(page, form, "Outcome", "Successful");
  await form.getByLabel("Outcome explanation").fill("Labels went up in March.");
  await save(form);
  const outcome = page.getByTestId("initiative-outcome");
  await expect(outcome).toContainText("Successful");
  await expect(outcome).toContainText("Labels went up in March.");

  form = await edit(page, "outcome");
  await form
    .getByLabel("Outcome explanation")
    .fill("Labels went up in all halls.");
  await save(form);
  await expect(outcome).toContainText("Labels went up in all halls.");

  const { data: row } = await admin()
    .from("initiatives")
    .select(
      "title, description, progress_summary, notes, lessons_learned, handoff_notes, start_date, target_date, outcome_explanation, custom_fields, categories(label), initiative_statuses(kind), initiative_owners(role, committee_id)",
    )
    .eq("id", initiative.id)
    .single();
  expect(row).toMatchObject({
    title: newTitle,
    description: "Label all allergens by spring break.",
    progress_summary: "Dining agreed to a pilot.",
    notes: "Dining prefers email.",
    lessons_learned: "Start with one hall.",
    handoff_notes: "Ask for the vendor contact.",
    start_date: "2026-11-02",
    target_date: "2036-03-01",
    outcome_explanation: "Labels went up in all halls.",
    categories: { label: "Finance" },
    initiative_statuses: { kind: "done" },
  });
  expect(Object.values(row!.custom_fields as object)).toContain(
    "Dining services",
  );
  expect(row!.initiative_owners).toContainEqual(
    expect.objectContaining({ role: "supporter" }),
  );
});

test("the page fits a 375px phone, and people who can't edit see values only", async ({
  page,
}) => {
  const me = await member("phone", "Caucus Senator");
  const viewer = await member("viewer", "SGA Advisor");
  const initiative = await seedInitiative(
    `E2E ${unique("A rather long initiative title that has to wrap on a phone screen")}`,
    me.memberId,
  );
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, me.email, `/initiatives/${initiative.ref}`);

  const noSideways = async () => {
    const [scroll, client] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ]);
    expect(scroll).toBeLessThanOrEqual(client);
  };
  await expect(page.getByRole("region", { name: "Post update" })).toBeVisible();
  await noSideways();
  // One column: the details come after the content.
  const details = page.getByRole("complementary", {
    name: "Initiative details",
  });
  const activity = page.getByRole("region", { name: "Activity" });
  const [detailsBox, activityBox] = await Promise.all([
    details.boundingBox(),
    activity.boundingBox(),
  ]);
  expect(detailsBox!.y).toBeGreaterThan(activityBox!.y);
  // An open editor fits too.
  const form = await edit(page, "lead");
  await expect(form.getByRole("combobox", { name: "Lead" })).toBeVisible();
  await noSideways();
  await page.getByRole("tab", { name: "Changelog" }).click();
  await noSideways();

  // A Viewer reads everything but is offered no editing.
  await page.context().clearCookies();
  await signIn(page, viewer.email, `/initiatives/${initiative.ref}`);
  await expect(
    page.getByRole("heading", { level: 1, name: /A rather long initiative/ }),
  ).toBeVisible();
  await expect(page.getByTestId("initiative-properties")).toContainText(
    "In Progress",
  );
  await expect(page.getByRole("region", { name: "Post update" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add blocker" })).toHaveCount(
    0,
  );
  await noSideways();
});
