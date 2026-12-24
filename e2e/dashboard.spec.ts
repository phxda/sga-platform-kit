import { expect as baseExpect, test } from "./helpers/test";
import { parseCsv } from "./helpers/csv";
import { enforcesTiming, PERF } from "./helpers/perf";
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

// Task 6.2, the Home Dashboard. Every test signs in as members created here (the demo users
// belong to other specs). Read-only checks use a fixed window that ends Oct 30, 2026, the
// demo seed's "today": records other specs create while this one runs are created later, so
// they stay out of every number checked. The tests that act create their own "E2E ..."
// initiatives, which e2e/helpers/cleanup.ts removes with their requests and owners.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);
test.describe.configure({ mode: "serial" });

const WINDOW = "from=2026-08-24&to=2026-10-30";
const WINDOW_FILTERS = { from: "2026-08-24", to: "2026-10-30" };

type Member = {
  email: string;
  fullName: string;
  memberId: string;
  userId: string;
};

async function member(who: string, positionName: string): Promise<Member> {
  const email = demoEmail(`e2e-dash-${who}`);
  const fullName = `E2E ${who} ${unique("d").slice(2)}`;
  const ids = await createActiveMember({ email, fullName, positionName });
  return { email, fullName, ...ids };
}

async function signIn(page: Page, email: string, next: string) {
  const response = await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
  expect(response?.ok()).toBe(true);
}

const attention = (page: Page) =>
  page.getByRole("region", { name: "Needs attention" });
const group = (page: Page, key: string) =>
  attention(page).locator(
    `[data-testid="attention-group"][data-metric="${key}"]`,
  );
const card = (page: Page, key: string) =>
  page
    .getByRole("region", { name: "Summary" })
    .locator(`[data-testid="summary-card"][data-metric="${key}"]`);
const numberIn = async (text: Promise<string>) =>
  Number(/\d+/.exec(await text)?.[0] ?? NaN);

/** A metric's value and ids as `who` sees them (row security applies). */
async function metric(
  who: Member,
  key: string,
  filters: Record<string, string>,
) {
  const client = await signedInClient(who.userId, who.email);
  const { data, error } = await client.rpc("metrics", {
    p_filters: filters,
    p_keys: [key],
  });
  if (error) throw error;
  const row = data!.find((r) => r.group_key === null);
  return { value: Number(row?.value ?? 0), ids: row?.ids ?? [] };
}

let leader: Member;

test.beforeAll(async () => {
  leader = await member("leader", "Secretary");
});

test("Leadership sees what's stuck and who owns it without opening a record", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, leader.email, `/?${WINDOW}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Home Dashboard",
  );

  // The spec's five groups, each counted exactly as the metrics layer counts them.
  for (const [key, label] of [
    ["overdue_updates", "Initiatives with overdue updates"],
    ["blockers_open", "Unresolved blockers"],
    ["communications_pending", "Communications awaiting a response"],
    ["followups_overdue", "Overdue follow-ups"],
    ["unowned", "Initiatives without an owner"],
  ] as const) {
    const g = group(page, key);
    await expect(g.getByRole("heading", { level: 3 })).toContainText(label);
    const expected = await metric(leader, key, WINDOW_FILTERS);
    await expect(g.getByTestId("group-count")).toHaveText(
      String(expected.value),
    );
  }

  // The demo seed has something stuck in each initiative group.
  const db = admin();
  for (const key of ["overdue_updates", "blockers_open", "unowned"]) {
    const rows = group(page, key).getByTestId("attention-row");
    expect(await rows.count(), key).toBeGreaterThan(0);
    // Every row names its owner: the active leads from the database, or "No lead".
    for (const row of await rows.all()) {
      const ref = (await row.locator(".font-mono").first().innerText()).trim();
      const { data: initiative } = await db
        .from("initiatives")
        .select(
          "initiative_owners(role, members!initiative_owners_member_id_fkey(display_name, status), committees(name))",
        )
        .eq("ref", ref)
        .single();
      const leads = (
        initiative!.initiative_owners as unknown as {
          role: string;
          members: { display_name: string; status: string } | null;
          committees: { name: string } | null;
        }[]
      )
        .filter((o) => o.role === "lead")
        .flatMap((o) =>
          o.members
            ? o.members.status === "active"
              ? [o.members.display_name]
              : []
            : [o.committees!.name],
        );
      const owner = row.getByTestId("attention-owner");
      if (leads.length === 0) await expect(owner).toContainText("No lead");
      for (const lead of leads) await expect(owner).toContainText(lead);
    }
  }

  // Roadblocks for Leadership is one of the seven figures, with its change.
  const roadblocks = await metric(leader, "roadblocks", WINDOW_FILTERS);
  await expect(card(page, "roadblocks").getByTestId("card-value")).toHaveText(
    String(roadblocks.value),
  );
  await expect(page.getByTestId("summary-card")).toHaveCount(7);
  // All of it answered on the dashboard itself.
  expect(new URL(page.url()).pathname).toBe("/");
});

test("each card's count equals the length of the list it opens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, leader.email, `/?${WINDOW}`);

  const follow = async (
    open: (page: Page) => Promise<number>,
    path: string,
  ) => {
    await expect(async () => {
      await page.goto(`/?${WINDOW}`);
      const count = await open(page);
      await expect(page).toHaveURL(new RegExp(`${path}\\?.*metric=`));
      await expect(page.getByTestId("metric-banner")).toBeVisible();
      const listed = await numberIn(
        page
          .locator(":visible")
          .getByTestId("result-count")
          .first()
          .innerText(),
      );
      expect(listed).toBe(count);
      // The list keeps the dashboard's filters.
      expect(page.url()).toContain("from=2026-08-24");
      expect(page.url()).toContain("to=2026-10-30");
    }).toPass({ timeout: 60_000 });
  };

  for (const [key, path] of [
    ["initiatives_total", "/initiatives"],
    ["initiatives_in_progress", "/initiatives"],
    ["initiatives_completed", "/initiatives"],
    ["roadblocks", "/initiatives"],
    ["overdue_updates", "/initiatives"],
    ["communications_active", "/communications"],
    ["followups_overdue", "/calendar"],
  ] as const) {
    await follow(async (p) => {
      const c = card(p, key);
      const value = await numberIn(c.getByTestId("card-value").innerText());
      await c.getByRole("link").first().click();
      return value;
    }, path);
  }

  // A status in the chart opens the initiatives it counts.
  await follow(async (p) => {
    const segment = p
      .getByRole("region", { name: "By status" })
      .getByRole("link", { name: /^In Progress: / });
    const value = await numberIn(
      segment.getAttribute("aria-label").then((v) => v!.split(":")[1]!),
    );
    await segment.click();
    return value;
  }, "/initiatives");
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`matches the prototype's layout at ${viewport.width}px, ${theme} theme`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));
      await page.setViewportSize(viewport);
      await signIn(page, leader.email, `/?${WINDOW}`);
      await page.evaluate(
        (t) => document.documentElement.setAttribute("data-theme", t),
        theme,
      );
      await expect(
        page.getByRole("region", { name: "Upcoming deadlines" }),
      ).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Recently completed" }),
      ).toBeVisible();

      const box = async (selector: ReturnType<Page["locator"]>) =>
        (await selector.boundingBox())!;
      const cards = page.getByTestId("summary-card");
      await expect(cards).toHaveCount(7);
      const tops = await Promise.all(
        (await cards.all()).map(async (c) => (await box(c)).y),
      );
      const needs = await box(attention(page));
      const status = await box(page.getByRole("region", { name: "By status" }));

      if (viewport.width === 1440) {
        // One flat row of seven; Needs attention on the left two-thirds, the charts right.
        expect(new Set(tops).size).toBe(1);
        expect(status.x).toBeGreaterThan(needs.x + needs.width - 1);
        expect(needs.width).toBeGreaterThan(status.width * 1.8);
        await expect(
          page.getByRole("button", { name: "Committee" }),
        ).toBeHidden();
        await page.getByRole("button", { name: "Filters" }).click();
        await expect(
          page.getByRole("button", { name: "Committee" }),
        ).toBeVisible();
      } else {
        // Two columns of cards; sections stack; filters behind one button.
        expect(tops[0]).toBe(tops[1]);
        expect(tops[2]).toBeGreaterThan(tops[1]!);
        expect(status.y).toBeGreaterThan(needs.y + needs.height - 1);
        await expect(
          page.getByRole("button", { name: "Committee" }),
        ).toBeHidden();
        await page.getByRole("button", { name: "Filters" }).click();
        await expect(
          page.getByRole("button", { name: "Committee" }),
        ).toBeVisible();
      }

      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(0);
      expect(
        await page.evaluate(
          () => getComputedStyle(document.documentElement).backgroundColor,
        ),
      ).toBe(theme === "light" ? "rgb(246, 245, 242)" : "rgb(11, 19, 34)");
      expect(errors).toEqual([]);
    });
  }
}

test("the charts have text alternatives and every status shows its glyph and label", async ({
  page,
}) => {
  await signIn(page, leader.email, `/?${WINDOW}`);
  const chart = page.getByRole("region", { name: "By status" });
  await expect(chart.getByTestId("status-legend")).toHaveAttribute(
    "aria-label",
    /^Initiatives by status: .*In Progress \d+/,
  );
  // Each legend row: a glyph (svg) and a label, never color alone.
  const rows = chart.getByTestId("status-legend").getByRole("listitem");
  expect(await rows.count()).toBeGreaterThan(0);
  for (const row of await rows.all()) {
    await expect(row.locator("svg")).toHaveCount(1);
    expect((await row.innerText()).trim()).toMatch(/[A-Za-z]/);
  }
  // Keyboard: the first card is reachable and opens its list with Enter.
  const first = card(page, "initiatives_total").getByRole("link");
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/initiatives\?.*metric=initiatives_total/);
});

test("loads in under a second on demo data", PERF, async ({ page }) => {
  await signIn(page, leader.email, "/");
  // Server render and data, streamed to the end of the document. The dev server compiles
  // on first request and the suite shares the machine, so take the median of several loads.
  const timings: number[] = [];
  // Two throwaway loads first: the first compiles the route, the second fills caches.
  await page.request.get("/");
  await page.request.get("/");
  for (let i = 0; i < 5; i++) {
    const start = Date.now();
    const response = await page.request.get("/");
    const html = await response.text();
    timings.push(Date.now() - start);
    expect(response.ok()).toBe(true);
    expect(html).toContain("Upcoming deadlines");
    expect(html).toContain("Needs attention");
  }
  timings.sort((a, b) => a - b);
  const median = timings[2]!;
  test.info().annotations.push({
    type: "timing",
    description: `dashboard loads (ms): ${timings.join(", ")}`,
  });
  if (enforcesTiming()) expect(median).toBeLessThan(1000);
});

test("tiers without Leadership see the dashboard, only what they may read and do", async ({
  page,
}) => {
  const viewer = await member("viewer", "SGA Advisor");
  const senator = await member("senator", "Caucus Senator");
  for (const who of [viewer, senator]) {
    await signIn(page, who.email, `/?${WINDOW}`);
    await expect(page.getByTestId("summary-card")).toHaveCount(7);
    await expect(page.getByTestId("attention-group")).toHaveCount(5);
    // Counts are what row security lets them read.
    for (const key of ["followups_overdue", "overdue_updates"]) {
      const expected = await metric(who, key, WINDOW_FILTERS);
      await expect(group(page, key).getByTestId("group-count")).toHaveText(
        String(expected.value),
      );
    }
    // Neither may request updates or assign owners; rows offer "Open" instead.
    await expect(
      attention(page).getByRole("button", { name: /^Request update/ }),
    ).toHaveCount(0);
    await expect(
      attention(page).getByRole("button", { name: /^Assign owner/ }),
    ).toHaveCount(0);
    await expect(
      group(page, "overdue_updates")
        .getByRole("link", { name: /^Open INI-/ })
        .first(),
    ).toBeVisible();
  }
  // A Viewer counts fewer overdue follow-ups than Leadership: standalone tasks are private.
  const asViewer = await metric(viewer, "followups_overdue", WINDOW_FILTERS);
  const asLeader = await metric(leader, "followups_overdue", WINDOW_FILTERS);
  expect(asViewer.value).toBeLessThan(asLeader.value);
});

/** An initiative led by `leadId` (or no one), last updated `daysAgo` days ago. */
async function seedInitiative(input: {
  title: string;
  originatorId: string;
  leadId: string | null;
  committeeId?: string;
  daysAgo: number;
}) {
  const db = admin();
  const [status, category] = await Promise.all([
    db
      .from("initiative_statuses")
      .select("id")
      .eq("label", "In Progress")
      .single(),
    db.from("categories").select("id").eq("label", "Other").single(),
  ]);
  const last = new Date(Date.now() - input.daysAgo * 86_400_000).toISOString();
  const { data, error } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title: input.title,
      description: "Created by an end-to-end test.",
      originating_member_id: input.originatorId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      status_changed_at: last,
      last_update_at: last,
    })
    .select("id, ref")
    .single();
  if (error) throw error;
  const owners = [
    ...(input.leadId
      ? [
          {
            initiative_id: data.id,
            role: "lead" as const,
            member_id: input.leadId,
          },
        ]
      : []),
    ...(input.committeeId
      ? [
          {
            initiative_id: data.id,
            role: "supporter" as const,
            committee_id: input.committeeId,
          },
        ]
      : []),
  ];
  if (owners.length) {
    const { error: ownerError } = await db
      .from("initiative_owners")
      .insert(owners);
    if (ownerError) throw ownerError;
  }
  return data;
}

test("Request update and Assign owner work from Needs attention", async ({
  page,
}) => {
  const owner = await member("owner", "Caucus Senator");
  const stale = await seedInitiative({
    title: `E2E ${unique("Stale shuttle survey")}`,
    originatorId: owner.memberId,
    leadId: owner.memberId,
    daysAgo: 30,
  });
  const orphan = await seedInitiative({
    title: `E2E ${unique("Orphan wellness days")}`,
    originatorId: owner.memberId,
    leadId: null,
    daysAgo: 1,
  });

  // Narrowed to the owner's initiatives so only these two are listed.
  await signIn(page, leader.email, `/?member=${owner.memberId}`);
  const overdue = group(page, "overdue_updates");
  await expect(overdue.getByTestId("attention-row")).toHaveCount(1);
  await expect(overdue.getByTestId("attention-owner")).toHaveText(
    `Led by ${owner.fullName}`,
  );
  await overdue
    .getByRole("button", { name: `Request update on ${stale.ref}` })
    .click();
  const ask = page.getByRole("dialog", {
    name: `Request an update on ${stale.ref}?`,
  });
  await ask.getByRole("button", { name: "Send request" }).click();
  await expect(ask).toHaveCount(0);
  await expect(overdue).toContainText("Update requested");
  const { data: requests } = await admin()
    .from("update_requests")
    .select("requested_by")
    .eq("initiative_id", stale.id);
  expect(requests).toEqual([{ requested_by: leader.memberId }]);

  const unowned = group(page, "unowned");
  await expect(unowned.getByTestId("attention-owner")).toContainText("No lead");
  await unowned
    .getByRole("button", { name: `Assign owner to ${orphan.ref}` })
    .click();
  const assign = page.getByRole("dialog", {
    name: `Assign an owner to ${orphan.ref}`,
  });
  await assign.getByRole("combobox", { name: "Lead" }).fill(owner.fullName);
  await page.getByRole("option", { name: owner.fullName }).click();
  await assign.getByRole("button", { name: "Assign owner" }).click();
  await expect(assign).toHaveCount(0);
  await expect(unowned).toContainText("Every open initiative has a lead.");
  const { data: owners } = await admin()
    .from("initiative_owners")
    .select("role, member_id")
    .eq("initiative_id", orphan.id);
  expect(owners).toEqual([{ role: "lead", member_id: owner.memberId }]);
});

test("a Committee Lead may request updates on their committee's initiatives only", async ({
  page,
}) => {
  const committeeId = await ensureCommittee(
    "E2E Dashboard Committee",
    "e2e-dashboard-committee",
  );
  await ensurePosition("E2E Dashboard Chair", "committee_lead", {
    group: "senate_internal",
    requiresCommittee: true,
  });
  const chair = await member("chair", "Caucus Senator");
  const { data: position } = await admin()
    .from("positions")
    .select("id")
    .eq("name", "E2E Dashboard Chair")
    .single();
  const { error } = await admin().from("member_positions").insert({
    member_id: chair.memberId,
    position_id: position!.id,
    committee_id: committeeId,
  });
  if (error) throw error;
  const owner = await member("committee-owner", "Caucus Senator");
  const ours = await seedInitiative({
    title: `E2E ${unique("Committee shuttle")}`,
    originatorId: owner.memberId,
    leadId: owner.memberId,
    committeeId,
    daysAgo: 30,
  });

  await signIn(page, chair.email, "/");
  const overdue = group(page, "overdue_updates");
  // Their committee's stale initiative is listed with the action...
  await page.goto(`/?committee=${committeeId}`);
  await expect(
    group(page, "overdue_updates").getByRole("button", {
      name: `Request update on ${ours.ref}`,
    }),
  ).toBeVisible();
  // ...and the demo seed's, outside their committee, are not actionable.
  await page.goto(`/?${WINDOW}`);
  await expect(overdue.getByTestId("attention-row").first()).toBeVisible();
  await expect(
    overdue.getByRole("button", { name: /^Request update/ }),
  ).toHaveCount(0);

  // Everyone's Initiatives page and CSV open on what the dashboard counts (D14).
  const total = await numberIn(
    card(page, "initiatives_total").getByTestId("card-value").innerText(),
  );
  expect(total).toBeGreaterThan(0);
  await page.goto(`/initiatives?${WINDOW}`);
  await expect(
    page.locator(":visible").getByTestId("result-count").first(),
  ).toContainText(new RegExp(`\\b${total}\\b`));
  const csv = await page.request.get(`/api/export/csv/initiatives?${WINDOW}`);
  expect(parseCsv(await csv.text())).toHaveLength(total + 1);
});
