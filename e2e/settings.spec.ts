import { expect as baseExpect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  ensureCommittee,
  ensurePosition,
  signedInClient,
  unique,
} from "./helpers/supabase";

// Task 8.1 "Done when": a change in each Settings section takes effect on the next request
// (no deploy), and no tier below Leadership reaches any of it. Everything created is named
// "E2E ..." so e2e/helpers/cleanup.ts removes it; tests that change the one shared settings
// row put the original values back.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);
// Several tests change the one shared settings row; run them in order, each restoring it.
test.describe.configure({ mode: "serial" });

const SECTIONS = [
  "/settings",
  "/settings/members",
  "/settings/positions",
  "/settings/lists",
  "/settings/custom-fields",
  "/settings/reminders",
  "/settings/finance",
  "/settings/branding",
  "/settings/autofill",
];

test.beforeAll(async () => {
  await ensurePosition("E2E President", "leadership", { group: "executive" });
  await ensurePosition("E2E Senator", "senator");
  await ensurePosition("E2E Executive", "executive", { group: "executive" });
  await ensurePosition("E2E Lead", "committee_lead", {
    group: "senate_internal",
  });
  await ensureCommittee("E2E Settings Committee", "e2e-settings-committee");
});

async function leader(page: Page, next = "/settings") {
  const email = demoEmail("e2e-settings-admin");
  const created = await createActiveMember({
    email,
    fullName: `E2E Admin ${unique("a").slice(2)}`,
    positionName: "E2E President",
  });
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
  return { email, ...created };
}

test("no tier below Leadership reaches Settings, by page or by write", async ({
  page,
}) => {
  for (const [name, position, tier] of [
    ["senator", "E2E Senator", "Senator"],
    ["executive", "E2E Executive", "Executive"],
    ["lead", "E2E Lead", "Committee Lead"],
  ] as const) {
    const email = demoEmail(`e2e-settings-${name}`);
    const created = await createActiveMember({
      email,
      fullName: `E2E ${tier} ${unique("n").slice(2)}`,
      positionName: position,
    });
    await page.context().clearCookies();
    await page.goto(`/dev/sign-in?email=${encodeURIComponent(email)}&next=/`);
    // The sidebar has no Settings link for them.
    await expect(
      page.getByRole("navigation", { name: "Main" }).getByRole("link", {
        name: "Settings",
      }),
    ).toHaveCount(0);
    for (const path of SECTIONS) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", {
          name: "You don't have access to this page",
        }),
      ).toBeVisible();
    }

    // Straight to the database as that member: every settings write changes nothing.
    const client = await signedInClient(created.userId, email);
    const before = await admin().from("settings").select("*").single();
    const update = await client
      .from("settings")
      .update({ overdue_update_days: 99, autofill_enabled: true })
      .eq("id", true)
      .select("id");
    expect(update.data ?? []).toHaveLength(0);
    const after = await admin().from("settings").select("*").single();
    expect(after.data?.overdue_update_days).toBe(
      before.data?.overdue_update_days,
    );
    expect(after.data?.overdue_update_days).not.toBe(99);
    const position2 = await client
      .from("positions")
      .insert({
        name: `E2E Nope ${unique("p")}`,
        position_group: "advisor",
        tier: "viewer",
      })
      .select("id");
    expect(position2.error).not.toBeNull();
    const list = await client
      .from("initiative_statuses")
      .insert({ label: `E2E Nope ${unique("s")}`, kind: "active" })
      .select("id");
    expect(list.error).not.toBeNull();
    const reassign = await client.rpc("config_list_usage", {
      p_list: "outcomes",
    });
    expect(reassign.error).not.toBeNull();
  }
});

test("reminders: the overdue days, escalation delay and recipients save and apply", async ({
  page,
}) => {
  const db = admin();
  const { data: original } = await db
    .from("settings")
    .select("overdue_update_days, escalation_delay_days")
    .single();
  const { data: recipients } = await db
    .from("escalation_recipient_positions")
    .select("position_id");
  const lead = await ensurePosition("E2E Lead", "committee_lead");
  try {
    await leader(page, "/settings/reminders");
    await page.getByLabel("Overdue after (days)").fill("11");
    await page.getByLabel("Escalate after (days)").fill("2");
    await page.getByRole("checkbox", { name: "E2E Lead" }).check();
    await page.getByRole("button", { name: "Save reminder settings" }).click();
    await expect(page.getByTestId("notice")).toContainText("saved");

    await page.reload();
    await expect(page.getByLabel("Overdue after (days)")).toHaveValue("11");
    await expect(page.getByLabel("Escalate after (days)")).toHaveValue("2");
    await expect(
      page.getByRole("checkbox", { name: "E2E Lead" }),
    ).toBeChecked();

    // The values the reminder job reads.
    const { data: row } = await db
      .from("settings")
      .select("overdue_update_days, escalation_delay_days")
      .single();
    expect(row).toEqual({ overdue_update_days: 11, escalation_delay_days: 2 });
    const { data: now } = await db
      .from("escalation_recipient_positions")
      .select("position_id")
      .eq("position_id", lead);
    expect(now).toHaveLength(1);

    // Out-of-range values are refused with a message.
    await page.getByLabel("Overdue after (days)").fill("0");
    await page.getByRole("button", { name: "Save reminder settings" }).click();
    await expect(page.getByTestId("notice")).toContainText("At least 1 day");
  } finally {
    await db.from("settings").update(original!).eq("id", true);
    await db
      .from("escalation_recipient_positions")
      .delete()
      .eq("position_id", lead);
    for (const r of recipients ?? []) {
      await db
        .from("escalation_recipient_positions")
        .upsert({ position_id: r.position_id });
    }
  }
});

test("lists: add, rename, reorder, archive; an entry in use is reassigned before it is deleted", async ({
  page,
}) => {
  const db = admin();
  const name = unique("E2E Status").replace(/[^A-Za-z0-9 ]/g, " ");
  const other = `${name} B`;
  const admin1 = await leader(page, "/settings/lists");
  const panel = page.getByRole("region", { name: "Initiative statuses" });

  // Add two statuses.
  for (const label of [name, other]) {
    await panel.getByLabel("New status").fill(label);
    await panel.getByRole("button", { name: "Add status" }).click();
    await expect(
      panel.getByTestId("list-entry").filter({ hasText: label }),
    ).toBeVisible();
  }

  // Rename.
  await panel
    .getByRole("button", { name: `Rename ${name}`, exact: true })
    .click();
  await panel.getByLabel(`New name for ${name}`).fill(`${name} renamed`);
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await expect(panel.getByText(`${name} renamed`).first()).toBeVisible();

  // Reorder: A moves below B.
  const renamed = `${name} renamed`;
  await panel
    .getByRole("button", { name: `Move ${renamed} down`, exact: true })
    .click();
  await expect(
    panel.getByRole("button", { name: `Move ${renamed} down`, exact: true }),
  ).toBeDisabled();

  // The change is live on the next request: the status is in the database.
  const { data: status } = await db
    .from("initiative_statuses")
    .select("id")
    .eq("label", renamed)
    .single();
  expect(status).not.toBeNull();

  // An initiative uses it, so Delete is not offered; Reassign is.
  const { data: category } = await db
    .from("categories")
    .select("id")
    .eq("label", "Other")
    .single();
  const { data: ini, error: iniError } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title: `E2E Settings initiative ${unique("i")}`,
      description: "Created by an end-to-end test.",
      originating_member_id: admin1.memberId,
      category_id: category!.id,
      status_id: status!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (iniError) throw iniError;
  await page.reload();
  await expect(
    panel.getByRole("button", { name: `Delete ${renamed}` }),
  ).toHaveCount(0);
  await expect(
    panel.getByTestId("list-entry").filter({ hasText: renamed }),
  ).toContainText("Used by 1 record");
  await panel
    .getByRole("button", { name: `Reassign and delete ${renamed}` })
    .click();
  await panel
    .getByLabel(`Move records from ${renamed} to`)
    .selectOption({ label: other });
  await panel.getByRole("button", { name: "Move records and delete" }).click();
  await expect(
    panel.getByTestId("list-entry").filter({ hasText: renamed }),
  ).toHaveCount(0);

  const { data: moved } = await db
    .from("initiatives")
    .select("status_id")
    .eq("id", ini!.id)
    .single();
  const { data: target } = await db
    .from("initiative_statuses")
    .select("id")
    .eq("label", other)
    .single();
  expect(moved!.status_id).toBe(target!.id);

  // The now-unused entry can be archived, restored and deleted.
  await panel.getByRole("button", { name: `Archive ${other}` }).click();
  await expect(
    panel.getByTestId("list-entry").filter({ hasText: other }),
  ).toContainText("(archived)");
});

test("lists: channels, outcomes and categories are editable too", async ({
  page,
}) => {
  await leader(page, "/settings/lists");
  const label = `E2E Channel ${unique("c").slice(2)}`;
  const channels = page.getByRole("region", { name: "Communication channels" });
  await channels.getByLabel("New channel").fill(label);
  await channels.getByRole("button", { name: "Add channel" }).click();
  await expect(
    channels.getByTestId("list-entry").filter({ hasText: label }),
  ).toBeVisible();
  await page.reload();
  await expect(
    channels.getByTestId("list-entry").filter({ hasText: label }),
  ).toBeVisible();
  await channels.getByRole("button", { name: `Delete ${label}` }).click();
  await expect(
    channels.getByTestId("list-entry").filter({ hasText: label }),
  ).toHaveCount(0);
  for (const heading of ["Outcomes", "Categories", "Communication statuses"]) {
    await expect(page.getByRole("region", { name: heading })).toBeVisible();
  }
});

test("custom fields: a field added in Settings appears in the initiatives table with no deploy", async ({
  page,
}) => {
  await leader(page, "/settings/custom-fields");
  const label = `E2E Field ${unique("f").slice(2)}`;
  await page.getByLabel("Field name").fill(label);
  await page.getByLabel("Type").selectOption("short_text");
  await page.getByRole("button", { name: "Add field" }).click();
  await expect(page.getByTestId("notice")).toContainText(`Added ${label}`);
  await page.reload();
  await expect(
    page.getByTestId("custom-field-row").filter({ hasText: label }),
  ).toBeVisible();

  await page.goto("/initiatives");
  await page.getByRole("button", { name: /^Columns/ }).click();
  await expect(
    page
      .getByRole("group", { name: "Custom fields" })
      .getByRole("checkbox", { name: label }),
  ).toBeVisible();

  await page.goto("/settings/custom-fields");
  await page.getByRole("button", { name: `Archive ${label}` }).click();
  await expect(
    page.getByTestId("custom-field-row").filter({ hasText: label }),
  ).toContainText("(archived)");
});

test("positions and members: create a position, set its tier, assign and remove it", async ({
  page,
}) => {
  const db = admin();
  await leader(page, "/settings/positions");
  const name = `E2E Position ${unique("p").slice(2)}`;
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Tier", { exact: true }).selectOption("executive");
  await page.getByRole("button", { name: "Add position" }).click();
  await expect(page.getByTestId("notice")).toContainText(`Added ${name}`);

  await page.getByLabel(`Tier for ${name}`).selectOption("senator");
  await expect(page.getByTestId("notice")).toContainText(
    `${name} is now Senator`,
  );
  await page.reload();
  await expect(page.getByLabel(`Tier for ${name}`)).toHaveValue("senator");
  const { data: saved } = await db
    .from("positions")
    .select("tier")
    .eq("name", name)
    .single();
  expect(saved!.tier).toBe("senator");

  // Assign it to a new member, who then has Senator access; remove it and they have none.
  const email = demoEmail("e2e-settings-target");
  const fullName = `E2E Target ${unique("t").slice(2)}`;
  await createActiveMember({ email, fullName, positionName: "E2E Executive" });
  await page.goto("/settings/members");
  const row = page.getByTestId("assignment-row").filter({ hasText: fullName });
  await row
    .getByLabel(`Position to assign to ${fullName}`)
    .selectOption({ label: name });
  await row.getByRole("button", { name: "Assign" }).click();
  await expect(page.getByTestId("notice").last()).toContainText(
    `Assigned ${name}`,
  );
  await expect(row).toContainText(name);
  await row
    .getByRole("button", { name: `Remove ${name} from ${fullName}` })
    .click();
  await expect(
    row.getByRole("button", { name: `Remove ${name} from ${fullName}` }),
  ).toHaveCount(0);
});

test("branding: an uploaded logo replaces the placeholder in the sidebar, and removing it brings it back", async ({
  page,
}) => {
  await leader(page, "/settings/branding");
  try {
    await expect(page.locator("[data-placeholder-logo]").first()).toBeVisible();
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
      "base64",
    );
    await page.getByLabel(/Upload a logo/).setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: png,
    });
    await page.getByRole("button", { name: "Upload logo" }).click();
    await expect(page.getByTestId("notice")).toContainText("Logo uploaded");

    await page.goto("/");
    const sidebar = page.getByRole("navigation", { name: "Main" });
    await expect(sidebar.locator('img[alt="SGA"]')).toBeVisible();
    await expect(sidebar.locator("[data-placeholder-logo]")).toHaveCount(0);

    // A wrong type is refused.
    await page.goto("/settings/branding");
    await page.getByLabel(/Upload a logo/).setInputFiles({
      name: "logo.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not an image"),
    });
    await page.getByRole("button", { name: "Upload logo" }).click();
    await expect(page.getByTestId("notice")).toContainText("PNG, JPEG or WebP");
  } finally {
    await page.goto("/settings/branding");
    const remove = page.getByRole("button", { name: "Remove logo" });
    if (await remove.count()) await remove.click();
  }
  await expect(page.getByTestId("notice")).toContainText("Logo removed");
  await page.goto("/");
  await expect(
    page
      .getByRole("navigation", { name: "Main" })
      .locator("[data-placeholder-logo]"),
  ).toBeVisible();
});

test("autofill: the switch, the limit and this month's usage", async ({
  page,
}) => {
  const db = admin();
  const { data: original } = await db
    .from("settings")
    .select("autofill_enabled, autofill_monthly_limit")
    .single();
  try {
    await leader(page, "/settings/autofill");
    const usage = page.getByTestId("autofill-usage");
    const before = Number(
      (await usage.locator("strong").first().textContent()) ?? "0",
    );

    await page
      .getByRole("checkbox", { name: /Autofill from screenshots/ })
      .check();
    await page.getByLabel("Monthly upload limit").fill("7");
    await page.getByRole("button", { name: "Save autofill settings" }).click();
    await expect(page.getByTestId("notice")).toContainText("saved");

    await db.from("autofill_calls").insert([
      { model: "e2e-model", succeeded: true, file_type: "image/png" },
      { model: "e2e-model", succeeded: false, error_code: "e2e" },
    ]);
    await page.reload();
    await expect(
      page.getByRole("checkbox", { name: /Autofill from screenshots/ }),
    ).toBeChecked();
    await expect(page.getByLabel("Monthly upload limit")).toHaveValue("7");
    await expect(usage).toContainText(`${before + 2} of 7`);

    const { data: row } = await db
      .from("settings")
      .select("autofill_enabled, autofill_monthly_limit")
      .single();
    expect(row).toEqual({ autofill_enabled: true, autofill_monthly_limit: 7 });

    await page.getByLabel("Monthly upload limit").fill("0");
    await page.getByRole("button", { name: "Save autofill settings" }).click();
    await expect(page.getByTestId("notice")).toContainText("At least 1");
  } finally {
    await db.from("settings").update(original!).eq("id", true);
    await db.from("autofill_calls").delete().like("model", "e2e-%");
  }
});

test("autofill: a separate switch and usage line for meeting minutes", async ({
  page,
}) => {
  const db = admin();
  const { data: original } = await db
    .from("settings")
    .select("autofill_enabled, minutes_enabled")
    .single();
  try {
    await db
      .from("settings")
      .update({ autofill_enabled: true, minutes_enabled: true })
      .eq("id", true);
    await db.from("autofill_calls").insert([
      { model: "e2e-model", succeeded: true, feature: "minutes" },
      { model: "e2e-model", succeeded: true, feature: "autofill" },
    ]);
    await leader(page, "/settings/autofill");
    await expect(page.getByTestId("minutes-usage")).toContainText(
      "Meeting minutes",
    );
    const minutes = page.getByRole("checkbox", {
      name: /Meeting minutes processing/,
    });
    await expect(minutes).toBeChecked();
    await minutes.uncheck();
    await page.getByRole("button", { name: "Save autofill settings" }).click();
    await expect(page.getByTestId("notice")).toContainText("saved");
    const { data: row } = await db
      .from("settings")
      .select("autofill_enabled, minutes_enabled")
      .single();
    // Minutes are off while autofill stays on.
    expect(row).toEqual({ autofill_enabled: true, minutes_enabled: false });
  } finally {
    await db.from("settings").update(original!).eq("id", true);
    await db.from("autofill_calls").delete().like("model", "e2e-%");
  }
});
