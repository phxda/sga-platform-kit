import { expect as baseExpect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  ensurePosition,
  signedInClient,
  unique,
} from "./helpers/supabase";

// Task 7.2, the custom report builder. Every test signs in as members created here and
// reports only on records it made (the member filter is the fresh member), so the demo seed
// and parallel specs cannot change what it reads. Saved reports and records are named
// "E2E ..." so e2e/helpers/cleanup.ts removes them.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

test.beforeAll(async () => {
  await ensurePosition("E2E President", "leadership", { group: "executive" });
});

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, positionName = "Caucus Senator") {
  const email = demoEmail(`e2e-builder-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const created = await createActiveMember({ email, fullName, positionName });
  return { email, fullName, ...created };
}

async function one(table: "initiative_statuses" | "outcomes", label: string) {
  const { data } = await admin()
    .from(table)
    .select("id")
    .eq("label", label)
    .single();
  return data!.id;
}

/** An initiative led by `leadId`, inserted directly (the service role is trusted). */
async function initiative(
  title: string,
  leadId: string,
  status: "In Progress" | "Completed" = "In Progress",
) {
  const db = admin();
  const category = await db
    .from("categories")
    .select("id")
    .eq("label", "Other")
    .single();
  const closed = status === "Completed";
  const { data, error } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title,
      description: "Created by an end-to-end test.",
      originating_member_id: leadId,
      category_id: category.data!.id,
      status_id: await one("initiative_statuses", status),
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
      ...(closed
        ? {
            outcome_id: await one("outcomes", "Successful"),
            outcome_explanation: `Closed ${title}.`,
          }
        : {}),
    })
    .select("id")
    .single();
  if (error) throw error;
  if (closed)
    await db
      .from("initiatives")
      .update({ closed_at: new Date().toISOString() })
      .eq("id", data!.id);
  const { error: ownerError } = await db.from("initiative_owners").insert({
    initiative_id: data!.id,
    role: "lead",
    member_id: leadId,
  });
  if (ownerError) throw ownerError;
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Picks an option of a Radix select by its label. */
async function choose(
  page: Page,
  scope: ReturnType<Page["getByRole"]>,
  label: string,
  option: string,
) {
  await scope.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test("Leadership builds a report with a live preview, saves it, renames it and reopens it", async ({
  page,
}) => {
  const boss = await member("leadership", "E2E President");
  const tag = unique("Bld");
  await initiative(`E2E ${tag} alpha`, boss.memberId);
  await initiative(`E2E ${tag} beta`, boss.memberId, "Completed");

  await signIn(page, boss.email, "/reports/builder");
  await expect(
    page.getByRole("navigation", { name: "Reports" }).getByRole("link", {
      name: "Custom",
    }),
  ).toHaveAttribute("aria-current", "page");
  const build = page.getByRole("region", { name: "Build" });
  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview.getByTestId("report-chart")).toBeVisible();

  // The member filter narrows the report to this test's initiatives, with no page load.
  await page
    .getByRole("search", { name: "Filters" })
    .getByRole("button", { name: "Member", exact: true })
    .click();
  const memberFilter = page.getByRole("dialog", { name: "Member" });
  await memberFilter.getByRole("searchbox").fill(boss.fullName);
  await memberFilter.getByRole("checkbox", { name: boss.fullName }).click();
  await page.keyboard.press("Escape");
  await expect(preview.getByTestId("report-count")).toHaveText("2 groups.");
  const chart = preview.getByTestId("report-chart");
  await expect(chart).toHaveAttribute(
    "aria-label",
    /^Number of initiatives by status: .*In Progress, 1.*Completed, 1|^Number of initiatives by status: .*Completed, 1.*In Progress, 1/,
  );

  // One row per record, then a condition: the preview follows each change.
  await build
    .getByRole("radiogroup", { name: "Show" })
    .getByText("One row per record")
    .click();
  const table = preview.getByRole("table");
  await expect(
    table.getByRole("link", { name: `E2E ${tag} alpha` }),
  ).toBeVisible();
  await expect(
    table.getByRole("link", { name: `E2E ${tag} beta` }),
  ).toBeVisible();

  await build.getByRole("button", { name: "Add condition" }).click();
  await choose(page, build, "Condition 1 field", "Title");
  await build.getByRole("textbox", { name: "Condition 1 value" }).fill("alpha");
  await expect(
    table.getByRole("link", { name: `E2E ${tag} beta` }),
  ).toHaveCount(0);
  await expect(
    table.getByRole("link", { name: `E2E ${tag} alpha` }),
  ).toBeVisible();
  await expect(preview.getByTestId("report-count")).toHaveText("1 initiative.");

  // Save.
  const name = `E2E ${tag} report`;
  await page.getByRole("button", { name: "Save report" }).click();
  const saveDialog = page.getByRole("dialog", { name: "Save report" });
  await saveDialog.getByRole("textbox", { name: "Report name" }).fill(name);
  await saveDialog.getByRole("button", { name: "Save report" }).click();
  await expect(page).toHaveURL(/\/reports\/builder\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  const savedUrl = page.url();

  // Rename.
  const renamed = `E2E ${tag} renamed`;
  await page.getByRole("button", { name: "Rename" }).click();
  const renameDialog = page.getByRole("dialog", { name: "Rename report" });
  await renameDialog
    .getByRole("textbox", { name: "Report name" })
    .fill(renamed);
  await renameDialog.getByRole("button", { name: "Rename" }).click();
  await expect(
    page.getByRole("heading", { level: 2, name: renamed }),
  ).toBeVisible();
  expect(page.url()).toBe(savedUrl);

  // Reopen from the list: the definition comes back as saved.
  await page.goto("/reports/builder");
  await page
    .getByRole("region", { name: "Saved reports" })
    .getByRole("link", { name: renamed })
    .click();
  await expect(page).toHaveURL(savedUrl);
  await expect(
    page.getByRole("heading", { level: 2, name: renamed }),
  ).toBeVisible();
  const reopened = page.getByRole("region", { name: "Preview" });
  await expect(
    reopened.getByRole("link", { name: `E2E ${tag} alpha` }),
  ).toBeVisible();
  await expect(
    reopened.getByRole("link", { name: `E2E ${tag} beta` }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("radio", { name: "One row per record" }),
  ).toBeChecked();
  await expect(
    page.getByRole("search", { name: "Filters" }).getByRole("button", {
      name: "Member: 1 selected",
    }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Saved" })).toBeDisabled();
});

test("a Senator is refused the builder, and the database refuses their reports", async ({
  page,
}) => {
  const senator = await member("refused");
  const boss = await member("allowed", "E2E President");

  await signIn(page, senator.email, "/reports/builder");
  await expect(
    page.getByRole("heading", { name: "You don't have access to this page" }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Build" })).toHaveCount(0);

  const definition = {
    version: 1,
    entity: "initiatives",
    mode: "summary",
    groupBy: [{ field: "status" }],
    measures: [{ fn: "count" }],
  };
  const client = await signedInClient(senator.userId, senator.email);
  const refused = await client.rpc("run_report", { p_definition: definition });
  expect(refused.error?.code).toBe("42501");
  expect(refused.data).toBeNull();
  const saved = await client
    .from("saved_reports")
    .insert({ name: "E2E refused", definition });
  expect(saved.error?.code).toBe("42501");

  const bossClient = await signedInClient(boss.userId, boss.email);
  const allowed = await bossClient.rpc("run_report", {
    p_definition: definition,
  });
  expect(allowed.error).toBeNull();
  // Text in place of a name is refused, never run.
  const hostile = await bossClient.rpc("run_report", {
    p_definition: { ...definition, groupBy: [{ field: "(select 1)" }] },
  });
  expect(hostile.error?.code).toBe("22023");
});

test("on a phone the builder fits, works from the keyboard and its chart has a text alternative", async ({
  page,
}) => {
  const boss = await member("phone", "E2E President");
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, boss.email, "/reports/builder");

  const preview = page.getByRole("region", { name: "Preview" });
  const chart = preview.getByTestId("report-chart");
  await expect(chart).toBeVisible();
  await expect(chart).toHaveAttribute(
    "aria-label",
    /^Number of initiatives by status: .+, \d+/,
  );
  await noSidewaysScroll(page);

  // Keyboard only: choose Members in "Report on", then rows become the members.
  const build = page.getByRole("region", { name: "Build" });
  const reportOn = build.getByRole("combobox", { name: "Report on" });
  await reportOn.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Members" })).toBeVisible();
  // Typeahead moves to the option; Enter picks it.
  await page.keyboard.type("Mem");
  await expect(page.getByRole("option", { name: "Members" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(reportOn).toHaveText("Members");
  await expect(
    preview.getByRole("columnheader", { name: "Initiatives led" }),
  ).toBeVisible();
  await expect(preview.getByRole("table")).toBeVisible();

  // Tab reaches the next control after the record type, and Space switches to totals.
  await reportOn.focus();
  await page.keyboard.press("Tab");
  await expect(
    build.getByRole("radio", { name: "One row per record" }),
  ).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(build.getByRole("radio", { name: "Totals" })).toBeChecked();
  await expect(preview.getByTestId("report-count")).toBeVisible();
  await noSidewaysScroll(page);
});
