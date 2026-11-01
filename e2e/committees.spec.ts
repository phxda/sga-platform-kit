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

// Task 6.4, the Committees tab. Every test signs in as members created here (never the demo
// seed's); the committee, positions and records are named "E2E ..." so
// e2e/helpers/cleanup.ts removes them.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

const COMMITTEE = "E2E Committees Tab";
const visible = (page: Page) => page.locator(":visible");

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function committeeId() {
  await ensurePosition("E2E Committee Chair", "committee_lead", {
    group: "senate_internal",
    requiresCommittee: true,
  });
  // The shared E2E position marks its holders as Chair on the committee page.
  await admin()
    .from("positions")
    .update({ committee_role: "chair" })
    .eq("name", "E2E Committee Chair");
  return ensureCommittee(COMMITTEE, "e2e-committees-tab");
}

async function member(who: string, positionName: string, chairOf?: string) {
  const email = demoEmail(`e2e-cmte-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const created = await createActiveMember({ email, fullName, positionName });
  if (chairOf) {
    const { data: position } = await admin()
      .from("positions")
      .select("id")
      .eq("name", "E2E Committee Chair")
      .single();
    const { error } = await admin().from("member_positions").insert({
      member_id: created.memberId,
      position_id: position!.id,
      committee_id: chairOf,
    });
    if (error) throw error;
  }
  return { email, fullName, ...created };
}

async function initiative(title: string, leadId: string, committee: string) {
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
      originating_member_id: leadId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      start_date: "2026-09-01",
      target_date: "2026-12-01",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id, ref")
    .single();
  const { error } = await db.from("initiative_owners").insert([
    { initiative_id: data!.id, role: "lead", member_id: leadId },
    { initiative_id: data!.id, role: "supporter", committee_id: committee },
  ]);
  if (error) throw error;
  return { id: data!.id, ref: data!.ref };
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("a Committee Lead lands on their committee and generates its report", async ({
  page,
}) => {
  const id = await committeeId();
  const lead = await member("lead", "Caucus Senator", id);
  const title = `E2E ${unique("Committee goal")}`;
  await initiative(title, lead.memberId, id);

  // /committees sends a lead of exactly one committee to it.
  await signIn(page, lead.email, "/committees");
  await expect(page).toHaveURL(new RegExp(`/committees/${id}$`));
  await expect(
    page.getByRole("heading", { level: 1, name: COMMITTEE }),
  ).toBeVisible();
  // The lead is marked Chair on Members.
  await expect(visible(page).getByTestId("committee-role")).toHaveText("Chair");
  const tabs = page.getByRole("navigation", { name: "Committee sections" });
  for (const name of [
    "Members",
    "Initiatives",
    "Communications",
    "Assignments",
    "Report",
  ])
    await expect(tabs.getByRole("link", { name })).toBeVisible();

  // The index is still one link away.
  await page.getByRole("link", { name: "All committees" }).click();
  await expect(page).toHaveURL(/\/committees\?all=1$/);
  const row = visible(page)
    .getByTestId("committee-row")
    .filter({ hasText: COMMITTEE });
  await expect(row).toContainText("You lead this committee");
  await row.getByRole("link", { name: COMMITTEE, exact: true }).click();

  // Initiatives (table, then kanban) scoped to the committee.
  await tabs.getByRole("link", { name: "Initiatives" }).click();
  await expect(visible(page).getByRole("link", { name: title })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Initiative views" })
    .getByRole("link", { name: "Kanban" })
    .click();
  await expect(visible(page).getByText(title)).toBeVisible();

  // Assignments: the lead's own initiative.
  await tabs.getByRole("link", { name: "Assignments" }).click();
  const assignments = page.getByRole("region", { name: "Assignments" });
  await expect(assignments).toContainText(lead.fullName);
  await expect(assignments).toContainText(title);

  // The report is generated on demand: nothing is computed until the button is pressed.
  await tabs.getByRole("link", { name: "Report" }).click();
  await expect(page.getByTestId("report-table")).toHaveCount(0);
  await page.getByRole("link", { name: "Generate report" }).click();
  await expect(page).toHaveURL(/report=1/);
  const report = page.getByRole("region", { name: `${COMMITTEE} report` });
  await expect(report).toBeVisible();
  await expect(report.getByTestId("report-active")).toHaveText("1");
  await expect(report.getByTestId("report-goals_total")).toHaveText("1");
  // The chart has a text alternative that states the same numbers as the table.
  await expect(report.getByTestId("report-chart")).toHaveAttribute(
    "aria-label",
    /Active initiatives 1/,
  );
  await expect(
    report.getByRole("row", { name: new RegExp(lead.fullName) }),
  ).toContainText("1");
});

test("another Senator views a committee but cannot generate its report", async ({
  page,
}) => {
  const id = await committeeId();
  const senator = await member("senator", "Caucus Senator");
  await signIn(page, senator.email, `/committees/${id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: COMMITTEE }),
  ).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Committee sections" });
  for (const name of ["Members", "Initiatives", "Communications"])
    await expect(tabs.getByRole("link", { name })).toBeVisible();
  await expect(tabs.getByRole("link", { name: "Report" })).toHaveCount(0);
  await expect(tabs.getByRole("link", { name: "Assignments" })).toHaveCount(0);

  // Asking for the report by URL shows Members, not the report.
  await page.goto(`/committees/${id}?tab=report&report=1`);
  await expect(page.getByTestId("committee-tab")).toHaveAttribute(
    "data-tab",
    "members",
  );
  await expect(page.getByTestId("report-table")).toHaveCount(0);

  // A Senator's /committees is the index (no redirect).
  await page.goto("/committees");
  await expect(page).toHaveURL(/\/committees$/);
  await expect(visible(page).getByTestId("committee-row")).not.toHaveCount(0);

  // The database refuses too: the same call a page or action would make.
  const client = await signedInClient(senator.userId, senator.email);
  const { error } = await client.rpc("committee_report_metrics", {
    p_committee: id,
  });
  expect(error?.code).toBe("42501");
});

test("a lead of another committee is refused by the database", async () => {
  const id = await committeeId();
  const other = await ensureCommittee("E2E Committees Other", "e2e-cmte-other");
  const lead = await member("otherlead", "Caucus Senator", other);
  const client = await signedInClient(lead.userId, lead.email);
  const mine = await client.rpc("committee_report_metrics", {
    p_committee: other,
  });
  expect(mine.error).toBeNull();
  const theirs = await client.rpc("committee_report_metrics", {
    p_committee: id,
  });
  expect(theirs.error?.code).toBe("42501");
});

test("a Viewer reads committees, and the Executive affiliation lists its members", async ({
  page,
}) => {
  const viewer = await member("viewer", "SGA Advisor");
  const exec = await member("exec", "Treasurer");
  await signIn(page, viewer.email, "/committees");
  await expect(page).toHaveURL(/\/committees$/);
  const executive = visible(page)
    .getByTestId("committee-row")
    .filter({ hasText: /^Executive/ });
  await expect(executive).toBeVisible();
  await executive.getByRole("link", { name: "Executive", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Executive" }),
  ).toBeVisible();
  // Executive-group positions give the affiliation; the Treasurer is listed.
  await expect(
    visible(page).getByRole("link", { name: exec.fullName }),
  ).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Committee sections" });
  await expect(tabs.getByRole("link", { name: "Report" })).toHaveCount(0);
  await tabs.getByRole("link", { name: "Communications" }).click();
  await expect(
    page.getByRole("region", { name: /^Communications \(\d+\)$/ }),
  ).toBeVisible();
});

test("Leadership sees every committee's report tab, and index counts equal the lists they open", async ({
  page,
}) => {
  const president = await member("president", "President");
  await signIn(page, president.email, "/committees");
  // Leadership is not redirected.
  await expect(page).toHaveURL(/\/committees$/);
  const rows = visible(page).getByTestId("committee-row");
  // The seven standing committees and Executive (plus any E2E committees under test).
  expect(await rows.count()).toBeGreaterThanOrEqual(8);
  const total = await rows.count();

  // Each count is read on the index and again on the list it opens. Other specs create
  // initiatives while this runs, so a pair that straddles a change is read again.
  for (let i = 0; i < total; i++) {
    for (const kind of ["active", "overdue"] as const) {
      await expect(async () => {
        await page.goto("/committees");
        const link = visible(page).getByTestId(`committee-${kind}`).nth(i);
        const name = (await link.getAttribute("aria-label")) ?? "";
        const href = (await link.getAttribute("href")) ?? "";
        const count = Number((await link.innerText()).trim());
        await page.goto(href);
        await expect(visible(page).getByTestId("metric-banner")).toBeVisible();
        const listed = await visible(page)
          .getByTestId("result-count")
          .first()
          .innerText();
        expect(Number(/\d+/.exec(listed)?.[0]), name).toBe(count);
      }).toPass();
    }
  }

  await page.goto("/committees");
  await visible(page)
    .getByTestId("committee-row")
    .first()
    .getByRole("link")
    .first()
    .click();
  await expect(
    page
      .getByRole("navigation", { name: "Committee sections" })
      .getByRole("link", { name: "Report" }),
  ).toBeVisible();
});

test("the Committees tab has no sideways scroll at 375px", async ({ page }) => {
  const id = await committeeId();
  const lead = await member("mobile", "Caucus Senator", id);
  await initiative(`E2E ${unique("Mobile goal")}`, lead.memberId, id);
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, lead.email, "/committees?all=1");
  await expect(
    visible(page).getByTestId("committee-row").first(),
  ).toBeVisible();
  await noSidewaysScroll(page);
  for (const path of [
    `/committees/${id}`,
    `/committees/${id}?tab=initiatives`,
    `/committees/${id}?tab=initiatives&view=kanban`,
    `/committees/${id}?tab=communications`,
    `/committees/${id}?tab=assignments`,
    `/committees/${id}?tab=report&report=1`,
  ]) {
    await page.goto(path);
    await expect(page.getByTestId("committee-tab")).toBeVisible();
    await noSidewaysScroll(page);
  }
  await expect(page.getByTestId("report-table")).toBeVisible();
});
