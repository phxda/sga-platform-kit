import { expect as baseExpect, test } from "./helpers/test";
import type { Locator, Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  ensureCommittee,
  ensurePosition,
  signedInClient,
  unique,
} from "./helpers/supabase";

// Task 7.1, the standard reports. Every test signs in as members created here (never the demo
// seed's) and reads only what it made: the Organization report is filtered to one fresh
// member, so parallel specs cannot change its numbers. Records are named "E2E ..." so
// e2e/helpers/cleanup.ts removes them.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

const COMMITTEE = "E2E Reports Committee";
// The phone test counts nothing in it, so it cannot disturb the committee test.
const PHONE_COMMITTEE = "E2E Reports Phone Committee";

test.beforeAll(async () => {
  await ensurePosition("E2E President", "leadership", { group: "executive" });
});

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, positionName = "Caucus Senator") {
  const email = demoEmail(`e2e-reports-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const created = await createActiveMember({ email, fullName, positionName });
  return { email, fullName, ...created };
}

const leadership = () => member("leadership", "E2E President");

async function one(table: "initiative_statuses" | "outcomes", label: string) {
  const { data } = await admin()
    .from(table)
    .select("id")
    .eq("label", label)
    .single();
  return data!.id;
}

type Owners = { led?: string[]; supported?: string[]; committee?: string };

/** An initiative inserted directly with the owners given (the service role is trusted). */
async function initiative(
  title: string,
  originatorId: string,
  options: {
    status?: "In Progress" | "Completed" | "Abandoned / Discontinued";
    targetDate?: string;
    lastUpdateAt?: string;
  } & Owners = {},
) {
  const db = admin();
  const status = options.status ?? "In Progress";
  const closed = status !== "In Progress";
  const category = await db
    .from("categories")
    .select("id")
    .eq("label", "Other")
    .single();
  const { data, error } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title,
      description: "Created by an end-to-end test.",
      originating_member_id: originatorId,
      category_id: category.data!.id,
      status_id: await one("initiative_statuses", status),
      target_date: options.targetDate ?? "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: options.lastUpdateAt ?? new Date().toISOString(),
      ...(closed
        ? {
            outcome_id: await one("outcomes", "Successful"),
            outcome_explanation: `Closed ${title}.`,
          }
        : {}),
    })
    .select("id, ref")
    .single();
  if (error) throw error;
  if (closed)
    await db
      .from("initiatives")
      .update({ closed_at: new Date().toISOString() })
      .eq("id", data!.id);
  const owners = [
    ...(options.led ?? []).map((id) => ({
      initiative_id: data!.id,
      role: "lead" as const,
      member_id: id,
    })),
    ...(options.supported ?? []).map((id) => ({
      initiative_id: data!.id,
      role: "supporter" as const,
      member_id: id,
    })),
    ...(options.committee
      ? [
          {
            initiative_id: data!.id,
            role: "supporter" as const,
            committee_id: options.committee,
          },
        ]
      : []),
  ];
  if (owners.length) {
    const { error: ownersError } = await db
      .from("initiative_owners")
      .insert(owners);
    if (ownersError) throw ownersError;
  }
  return { id: data!.id, ref: data!.ref, title };
}

async function task(
  title: string,
  ownerId: string,
  initiativeId: string,
  done = false,
) {
  const { error } = await admin()
    .from("tasks")
    .insert({
      ref: "",
      title,
      owner_id: ownerId,
      due_date: "2035-01-01",
      initiative_id: initiativeId,
      ...(done
        ? { status: "done" as const, closed_at: new Date().toISOString() }
        : {}),
    });
  if (error) throw error;
}

const region = (page: Page, name: string | RegExp) =>
  page.getByRole("region", { name });
const cell = (scope: Locator, key: string) =>
  scope.getByTestId(`report-${key}`);
const numberOf = async (locator: Locator) =>
  Number(/-?\d+/.exec(await locator.innerText())?.[0] ?? NaN);
const card = (page: Page, key: string) =>
  region(page, "Summary")
    .locator(`[data-testid="summary-card"][data-metric="${key}"]`)
    .getByTestId("card-value");

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("Leadership generates the Organization report, and its numbers equal the Home Dashboard's", async ({
  page,
}) => {
  const owner = await member("owner");
  const boss = await leadership();
  const tag = unique("Org");
  await initiative(`E2E ${tag} running`, owner.memberId, {
    led: [owner.memberId],
  });
  await initiative(`E2E ${tag} quiet`, owner.memberId, {
    led: [owner.memberId],
    lastUpdateAt: "2020-01-01T12:00:00Z",
  });
  await initiative(`E2E ${tag} done`, owner.memberId, {
    led: [owner.memberId],
    status: "Completed",
  });
  await initiative(`E2E ${tag} dropped`, owner.memberId, {
    led: [owner.memberId],
    status: "Abandoned / Discontinued",
  });

  // The same filters on both pages: the one member's initiatives, in the default period.
  const query = `member=${owner.memberId}`;
  await signIn(page, boss.email, `/reports?${query}`);
  const report = region(page, "Organization report");
  await expect(report).toBeVisible();
  const reported: Record<string, number> = {};
  for (const key of [
    "initiatives_total",
    "initiatives_created",
    "initiatives_in_progress",
    "initiatives_completed",
    "initiatives_discontinued",
    "overdue_updates",
  ])
    reported[key] = await numberOf(cell(report, key));
  expect(reported).toEqual({
    initiatives_total: 4,
    initiatives_created: 4,
    initiatives_in_progress: 2,
    initiatives_completed: 1,
    initiatives_discontinued: 1,
    overdue_updates: 1,
  });
  // Status and outcome distributions, read from the report before leaving it.
  const inProgressRow = report
    .getByTestId("report-status-rows")
    .getByRole("row", { name: /In Progress/ });
  const reportedInProgress = await numberOf(
    inProgressRow.locator("td").first(),
  );
  const reportedSuccessful = await numberOf(
    report
      .getByTestId("report-outcome-rows")
      .getByRole("row", { name: /^Successful/ })
      .locator("td")
      .first(),
  );

  await page.goto(`/?${query}`);
  await expect(region(page, "Summary")).toBeVisible();
  for (const key of [
    "initiatives_total",
    "initiatives_in_progress",
    "initiatives_completed",
    "overdue_updates",
  ])
    expect(await numberOf(card(page, key)), key).toBe(reported[key]);
  const chartLink = region(page, "By status").getByRole("link", {
    name: /^In Progress: /,
  });
  expect(await numberOf(chartLink)).toBe(reportedInProgress);
  const outcome = region(page, "Outcomes").getByTestId("outcome-legend");
  expect(
    await numberOf(
      outcome.getByRole("listitem").filter({ hasText: /^Successful\d/ }),
    ),
  ).toBe(reportedSuccessful);
  expect(reportedSuccessful).toBe(2);

  // A number opens the list of the records behind it, and the list is as long as the number.
  await page.goto(`/reports?${query}`);
  await region(page, "Organization report")
    .getByTestId("report-initiatives_completed")
    .getByRole("link")
    .click();
  await expect(page).toHaveURL(/metric=initiatives_completed/);
  await expect(page.getByTestId("metric-banner")).toContainText("1 initiative");
  await expect(page.getByText(`E2E ${tag} done`)).toBeVisible();
  await expect(page.getByText(`E2E ${tag} running`)).toHaveCount(0);

  // The average time to close is not a count, so it opens the records it averaged.
  await page.goto(`/reports?${query}`);
  const average = region(page, "Organization report").getByTestId(
    "report-avg_days_to_close",
  );
  await expect(average).toContainText("0 days");
  await average.getByRole("link").click();
  await expect(page).toHaveURL(/report-records/);
  await expect(page.getByTestId("records-count")).toHaveText("2 records");
  await expect(
    page.getByTestId("records-list").getByText(`E2E ${tag} dropped`),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back to the report" }).first().click();
  await expect(region(page, "Organization report")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("member")).toBe(owner.memberId);
});

test("Leadership picks a Senator and reads their report, led and supported apart", async ({
  page,
}) => {
  const senator = await member("senator");
  const other = await member("colleague");
  const boss = await leadership();
  const tag = unique("Sen");
  const led = await initiative(`E2E ${tag} led`, senator.memberId, {
    led: [senator.memberId],
  });
  const supported = await initiative(`E2E ${tag} supported`, other.memberId, {
    led: [other.memberId],
    supported: [senator.memberId],
  });
  await task(`E2E ${tag} open task`, senator.memberId, led.id);
  await task(`E2E ${tag} done task`, senator.memberId, supported.id, true);
  const { error } = await admin()
    .from("progress_updates")
    .insert({
      initiative_id: led.id,
      author_id: senator.memberId,
      body: `E2E ${tag} progress`,
    });
  if (error) throw error;

  await signIn(page, boss.email, "/reports?report=senator");
  await expect(page.getByText("Choose a Senator").first()).toBeVisible();
  await page.getByRole("combobox", { name: "Senator" }).click();
  await page.getByRole("option", { name: senator.fullName }).click();
  const report = region(page, `${senator.fullName}, Senator report`);
  await expect(report).toBeVisible();
  expect(new URL(page.url()).searchParams.get("subject")).toBe(
    senator.memberId,
  );

  // Led and supported are separate rows with their own numbers.
  const table = report.getByTestId("report-table");
  expect(await numberOf(cell(table, "led"))).toBe(1);
  expect(await numberOf(cell(table, "supported"))).toBe(1);
  expect(await numberOf(cell(table, "workload_led"))).toBe(1);
  expect(await numberOf(cell(table, "workload_supported"))).toBe(1);
  expect(await numberOf(cell(table, "tasks_outstanding"))).toBe(1);
  expect(await numberOf(cell(table, "followups_completed"))).toBe(1);
  expect(await numberOf(cell(table, "progress_updates"))).toBe(1);
  expect(await numberOf(cell(table, "collaborations"))).toBe(1);
  await expect(report.getByTestId("report-chart")).toHaveAttribute(
    "aria-label",
    /Progress updates submitted 1, Communications logged 0/,
  );
  // The collaborative initiative is named with the Senator's part in it.
  await expect(
    report.getByRole("link", { name: new RegExp(`E2E ${tag} supported`) }),
  ).toBeVisible();

  // Each number opens the records behind it.
  await cell(table, "supported").getByRole("link").click();
  await expect(page).toHaveURL(/report-records/);
  await expect(page.getByTestId("records-count")).toHaveText("1 record");
  const list = page.getByTestId("records-list");
  await expect(list.getByText(`E2E ${tag} supported`)).toBeVisible();
  await expect(list.getByText(`E2E ${tag} led`)).toHaveCount(0);
  await page.getByRole("link", { name: "Back to the report" }).first().click();
  await expect(report).toBeVisible();

  await cell(report.getByTestId("report-table"), "progress_updates")
    .getByRole("link")
    .click();
  await expect(page.getByTestId("records-count")).toHaveText("1 record");
  await expect(
    page.getByTestId("records-list").getByText(`E2E ${tag} progress`),
  ).toBeVisible();
});

test("Leadership picks a committee and reads its report", async ({ page }) => {
  const committee = await ensureCommittee(COMMITTEE, "e2e-reports-committee");
  const lead = await member("committee-lead");
  const boss = await leadership();
  const tag = unique("Com");
  // A goal for the committee: target date inside the default (Fall 2026) term.
  await initiative(`E2E ${tag} goal`, lead.memberId, {
    led: [lead.memberId],
    committee,
    targetDate: "2026-12-01",
  });

  await signIn(page, boss.email, "/reports?report=committee");
  await page.getByRole("combobox", { name: "Committee" }).click();
  await page.getByRole("option", { name: COMMITTEE }).click();
  const report = region(page, `${COMMITTEE} report`);
  await expect(report).toBeVisible();
  const table = report.getByTestId("report-table");
  expect(await numberOf(cell(table, "active"))).toBe(1);
  expect(await numberOf(cell(table, "goals_total"))).toBe(1);
  expect(await numberOf(cell(table, "goals_done"))).toBe(0);
  await expect(report.getByTestId("report-chart")).toHaveAttribute(
    "aria-label",
    /Active initiatives 1/,
  );
  await expect(
    report.getByRole("heading", { name: "Workload by member" }),
  ).toBeVisible();

  await cell(table, "active").getByRole("link").click();
  await expect(page.getByTestId("records-count")).toHaveText("1 record");
  await expect(
    page.getByTestId("records-list").getByText(`E2E ${tag} goal`),
  ).toBeVisible();
});

test("a Senator and a Committee Lead are refused the Reports tab, the numbers and the records", async ({
  page,
}) => {
  const senator = await member("refused");
  const other = await member("elsewhere");
  const boss = await leadership();
  const committee = await ensureCommittee(COMMITTEE, "e2e-reports-committee");

  await signIn(page, senator.email, "/reports");
  await expect(
    page.getByRole("heading", { name: "You don't have access to this page" }),
  ).toBeVisible();
  await expect(page.getByTestId("report-table")).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Main" }).getByRole("link", {
      name: "Reports and Analytics",
    }),
  ).toHaveCount(0);

  // The records page refuses what the report functions refuse.
  for (const url of [
    `/report-records?report=organization&key=initiatives_total`,
    `/report-records?report=senator&key=led&subject=${other.memberId}`,
    `/report-records?report=committee&key=active&subject=${committee}`,
  ]) {
    await page.goto(url);
    await expect(
      page.getByRole("heading", {
        name: "You don't have access to this page",
      }),
    ).toBeVisible();
    await expect(page.getByTestId("records-count")).toHaveCount(0);
  }

  // The database refuses the same calls, whatever the route.
  const client = await signedInClient(senator.userId, senator.email);
  const theirs = await client.rpc("senator_report_metrics", {
    p_member: other.memberId,
  });
  expect(theirs.error?.code).toBe("42501");
  const committeeReport = await client.rpc("committee_report_metrics", {
    p_committee: committee,
  });
  expect(committeeReport.error?.code).toBe("42501");
  const own = await client.rpc("senator_report_metrics", {
    p_member: senator.memberId,
  });
  expect(own.error).toBeNull();

  // Leadership is let in to all three.
  const bossClient = await signedInClient(boss.userId, boss.email);
  expect(
    (
      await bossClient.rpc("senator_report_metrics", {
        p_member: other.memberId,
      })
    ).error,
  ).toBeNull();
  expect(
    (
      await bossClient.rpc("committee_report_metrics", {
        p_committee: committee,
      })
    ).error,
  ).toBeNull();
});

test("a Senator's own report in My Work links each number to its records", async ({
  page,
}) => {
  const senator = await member("own");
  const tag = unique("Own");
  await initiative(`E2E ${tag} mine`, senator.memberId, {
    led: [senator.memberId],
  });
  await signIn(page, senator.email, "/my-work");
  const report = region(page, "Senator report");
  await expect(report).toBeVisible();
  await cell(report.getByTestId("report-table"), "workload_led")
    .getByRole("link")
    .click();
  await expect(page).toHaveURL(/report-records/);
  await expect(page.getByTestId("records-count")).toHaveText("1 record");
  await expect(
    page.getByTestId("records-list").getByText(`E2E ${tag} mine`),
  ).toBeVisible();
  // Back goes to My Work, since this Senator has no Reports tab.
  await page.getByRole("link", { name: "Back to the report" }).first().click();
  await expect(page).toHaveURL(/\/my-work/);
});

test("the reports fit a phone and never rely on color alone", async ({
  page,
}) => {
  const senator = await member("phone");
  const boss = await leadership();
  const committee = await ensureCommittee(
    PHONE_COMMITTEE,
    "e2e-reports-phone-committee",
  );
  const tag = unique("Ph");
  await initiative(`E2E ${tag} one`, senator.memberId, {
    led: [senator.memberId],
    committee,
    status: "Completed",
  });
  await page.setViewportSize({ width: 375, height: 812 });

  await signIn(page, boss.email, `/reports?member=${senator.memberId}`);
  const org = region(page, "Organization report");
  await expect(org).toBeVisible();
  await noSidewaysScroll(page);

  // Status is a glyph and a label, in the portfolio and in the closed rows.
  for (const id of ["report-status-rows", "report-kind-rows"]) {
    const rows = org.getByTestId(id).getByRole("row");
    const count = await rows.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      await expect(rows.nth(i).locator("svg")).toHaveCount(1);
      expect((await rows.nth(i).innerText()).trim().length).toBeGreaterThan(0);
    }
  }
  // A number that is a link is underlined, not only colored.
  const link = org.getByTestId("report-initiatives_total").getByRole("link");
  expect(
    await link.evaluate((el) => getComputedStyle(el).textDecorationLine),
  ).toContain("underline");

  await page.goto(`/reports?report=senator&subject=${senator.memberId}`);
  await expect(
    region(page, `${senator.fullName}, Senator report`),
  ).toBeVisible();
  await noSidewaysScroll(page);

  await page.goto(`/reports?report=committee&subject=${committee}`);
  await expect(region(page, `${PHONE_COMMITTEE} report`)).toBeVisible();
  await noSidewaysScroll(page);

  await page.goto(
    `/report-records?report=senator&key=led&subject=${senator.memberId}`,
  );
  await expect(page.getByTestId("records-count")).toHaveText("1 record");
  await noSidewaysScroll(page);
});

test("a report prints without the app around it", async ({ page }) => {
  const boss = await leadership();
  await signIn(page, boss.email, "/reports");
  await expect(region(page, "Organization report")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await expect(page.getByRole("search", { name: "Filters" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
  await expect(page.getByTestId("print-header")).toBeVisible();
  await expect(page.getByTestId("print-header")).toContainText(
    "Organization report",
  );
  await expect(region(page, "Organization report")).toBeVisible();
});
