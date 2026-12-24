import { expect as baseExpect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  ensurePosition,
  unique,
} from "./helpers/supabase";

// Task 11.4: finance in search, CSV export, the Home Dashboard, My Work and Settings. A
// Finance chair sees it all; a senator sees none of it. Everything created is titled "E2E ..."
// so e2e/helpers/cleanup.ts removes it.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function financeChair() {
  const db = admin();
  const name = "E2E Finance Chair";
  const found = await db
    .from("positions")
    .select("id")
    .eq("name", name)
    .maybeSingle();
  if (!found.data) {
    const { data: committee } = await db
      .from("committees")
      .select("id")
      .eq("slug", "finance")
      .single();
    const { error } = await db.from("positions").insert({
      name,
      tier: "committee_lead",
      position_group: "senate_internal",
      committee_id: committee!.id,
    });
    if (error && error.code !== "23505") throw error;
  }
  return name;
}

async function member(who: string, position: string) {
  const email = demoEmail(`e2e-finp-${who}`);
  const created = await createActiveMember({
    email,
    fullName: `E2E ${who} ${unique("m").slice(2)}`,
    positionName: position,
  });
  return { email, ...created };
}

/** An open request, overdue longer than any demo one (the dashboard lists five), with the given member as its SGA contact. */
async function overdueRequest(title: string, contactId: string) {
  const db = admin();
  const { data: status } = await db
    .from("finance_statuses")
    .select("id")
    .eq("is_default", true)
    .single();
  const due = new Date(Date.now() - 1000 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const { data, error } = await db
    .from("finance_requests")
    .insert({
      ref: "",
      status_changed_at: new Date().toISOString(),
      title,
      description: "Seeded by the end-to-end test",
      requested_amount_cents: 45_000,
      status_id: status!.id,
      sga_contact_member_id: contactId,
      rso_name: "E2E Quokka Society",
      due_date: due,
    })
    .select("ref")
    .single();
  if (error) throw error;
  return data.ref;
}

test("a Finance chair sees finance in search, export, the dashboard and My Work", async ({
  page,
}) => {
  const lead = await member("chair", await financeChair());
  const title = `E2E Quokka banquet ${unique("q").slice(2)}`;
  const ref = await overdueRequest(title, lead.memberId);
  await signIn(page, lead.email, "/");

  await expect(page.getByTestId("finance-block")).toBeVisible();
  await expect(
    page.getByTestId("finance-block").getByText(title),
  ).toBeVisible();

  await page.goto("/my-work");
  await expect(
    page.getByRole("heading", { name: "Finance requests" }),
  ).toBeVisible();
  await expect(page.getByTestId("my-work-summary")).toContainText(
    "finance request",
  );
  await expect(page.getByText(title)).toBeVisible();

  const search = await page.request.get(
    `/api/search?q=${encodeURIComponent("Quokka banquet")}`,
  );
  const found = (await search.json()).results as {
    type: string;
    ref: string;
  }[];
  expect(found.some((r) => r.type === "finance_request" && r.ref === ref)).toBe(
    true,
  );

  const csv = await page.request.get("/api/export/csv/finance?q=Quokka");
  expect(csv.status()).toBe(200);
  const text = await csv.text();
  expect(text).toContain(ref);
  expect(text).toContain("450");

  await page.goto("/finance");
  await expect(page.getByTestId("export-csv")).toBeVisible();
});

test("a member without finance access gets no finance data anywhere", async ({
  page,
}) => {
  const chair = await member("owner", await financeChair());
  const title = `E2E Quokka secret ${unique("s").slice(2)}`;
  const ref = await overdueRequest(title, chair.memberId);
  const senator = await member("senator", "Caucus Senator");
  await signIn(page, senator.email, "/");

  await expect(page.getByTestId("finance-block")).toHaveCount(0);
  await expect(page.getByText(title)).toHaveCount(0);

  await page.goto("/my-work");
  await expect(page.getByTestId("my-work-summary")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Finance requests" }),
  ).toHaveCount(0);
  await expect(page.getByTestId("my-work-summary")).not.toContainText(
    "finance",
  );

  for (const q of ["Quokka secret", ref]) {
    const search = await page.request.get(
      `/api/search?q=${encodeURIComponent(q)}`,
    );
    const results = (await search.json()).results as { type: string }[];
    expect(results.filter((r) => r.type === "finance_request")).toEqual([]);
  }

  const csv = await page.request.get("/api/export/csv/finance");
  expect(csv.status()).toBe(403);
  expect(await csv.text()).not.toContain(ref);
  // The other CSVs hold no finance rows either.
  const initiatives = await page.request.get("/api/export/csv/initiatives");
  expect(await initiatives.text()).not.toContain(title);
});

test("Leadership manages finance statuses and stall days in Settings", async ({
  page,
}) => {
  await ensurePosition("E2E President", "leadership", { group: "executive" });
  const leader = await member("leader", "E2E President");
  await signIn(page, leader.email, "/settings/finance");
  await expect(
    page.getByRole("heading", { name: "Finance", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Stalled after (days)")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Finance statuses" }),
  ).toBeVisible();
  await expect(page.getByText("Under review").first()).toBeVisible();

  const before = (
    await admin().from("settings").select("finance_stall_days").single()
  ).data!.finance_stall_days;
  try {
    await page.getByLabel("Stalled after (days)").fill("21");
    await page.getByRole("button", { name: "Save finance settings" }).click();
    await expect(page.getByText("Finance settings saved.")).toBeVisible();
    const after = await admin()
      .from("settings")
      .select("finance_stall_days")
      .single();
    expect(after.data!.finance_stall_days).toBe(21);
  } finally {
    await admin()
      .from("settings")
      .update({ finance_stall_days: before })
      .eq("id", true);
  }

  // The Lists screen no longer carries them.
  await page.goto("/settings/lists");
  await expect(
    page.getByRole("heading", { name: "Finance statuses" }),
  ).toHaveCount(0);
});
