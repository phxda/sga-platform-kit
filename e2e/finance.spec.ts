import { expect as baseExpect, test } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  unique,
} from "./helpers/supabase";
import { enforcesTiming, PERF } from "./helpers/perf";

// Task 11.3, the Finance tab. Every test signs in as members created here: a Finance chair
// (a Committee Lead-tier position affiliated with Finance, which carries finance_access) and
// a senator who has none. Requests, documents and the position are titled "E2E ..." so
// e2e/helpers/cleanup.ts removes them. The shared Settings are never touched.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

const PDF = Buffer.from(
  "%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
);

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function financePosition() {
  const db = admin();
  const name = "E2E Finance Chair";
  const found = await db
    .from("positions")
    .select("id")
    .eq("name", name)
    .maybeSingle();
  if (found.data) return name;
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
  // Parallel tests may race to create it: a duplicate means another one won.
  if (error && error.code !== "23505") throw error;
  return name;
}

async function member(who: string, position: string) {
  const email = demoEmail(`e2e-fin-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const created = await createActiveMember({
    email,
    fullName,
    positionName: position,
  });
  return { email, fullName, ...created };
}

const chair = async (who: string) => member(who, await financePosition());

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function requestRows(count: number, prefix: string, memberId: string) {
  const db = admin();
  const { data: status } = await db
    .from("finance_statuses")
    .select("id")
    .eq("is_default", true)
    .single();
  const now = new Date().toISOString();
  const rows = Array.from({ length: count }, (_, i) => ({
    ref: "",
    status_changed_at: now,
    title: `${prefix} ${String(i + 1).padStart(2, "0")}`,
    description: "Seeded by the end-to-end test",
    requested_amount_cents: 10_000 + i * 100,
    status_id: status!.id,
    sga_contact_member_id: memberId,
    rso_name: i % 2 === 0 ? "E2E Chess Club" : "E2E Robotics Club",
  }));
  const { data, error } = await db
    .from("finance_requests")
    .insert(rows)
    .select("ref, title")
    .order("title");
  if (error) throw error;
  return data.map((r) => r.ref);
}

test("the Finance tab is for members with finance access only", async ({
  page,
}) => {
  const outsider = await member("outsider", "Caucus Senator");
  await signIn(page, outsider.email, "/");
  await expect(
    page.getByRole("navigation", { name: "Main" }).getByRole("link", {
      name: "Calendar and Follow-Ups",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Main" }).getByRole("link", {
      name: "Finance",
    }),
  ).toHaveCount(0);
  await page.goto("/finance");
  await expect(
    page.getByRole("heading", { name: "Finance", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("New request")).toHaveCount(0);
});

test("G then F opens Finance for a Finance chair", async ({ page }) => {
  const lead = await chair("keys");
  await signIn(page, lead.email, "/");
  await expect(
    page.getByRole("navigation", { name: "Main" }).getByRole("link", {
      name: "Finance",
    }),
  ).toBeVisible();
  // The shortcut listener attaches after hydration; try again until it is there.
  await expect(async () => {
    await page.keyboard.press("g");
    await page.keyboard.press("f");
    await expect(page).toHaveURL(/\/finance$/, { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await expect(
    page.getByRole("heading", { name: "Finance", exact: true }),
  ).toBeVisible();
});

test(
  "a Finance chair creates a request, logs an action, changes the status and attaches an invoice in under a minute",
  PERF,
  async ({ page }) => {
    const lead = await chair("flow");
    const title = `E2E ${unique("Spring banquet")}`;
    await signIn(page, lead.email, "/finance");
    await expect(
      page.getByRole("heading", { name: "Finance", exact: true }),
    ).toBeVisible();

    const started = Date.now();
    await page.getByRole("button", { name: "New request" }).click();
    const sheet = page.getByRole("dialog", { name: "New finance request" });
    await sheet.getByLabel("Title (required)").fill(title);
    await sheet
      .getByLabel("Description (required)")
      .fill("Catering for the spring banquet");
    await sheet
      .getByLabel("Requested amount (dollars) (required)")
      .fill("1,250.50");
    await sheet.getByLabel("RSO contact name").fill("E2E Chess Club");
    await sheet.getByRole("button", { name: "Create request" }).click();
    await expect(page).toHaveURL(/\/finance\/FIN-\d+/);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(
      page
        .getByRole("complementary", { name: "Request details" })
        .getByText("$1,250.50"),
    ).toBeVisible();
    const ref = page.url().split("/").pop()!;

    await page.getByRole("button", { name: "Add action" }).click();
    const action = page.getByRole("dialog", { name: "Add action" });
    await action.getByLabel("What happened (required)").fill("Quote received");
    await action.getByRole("button", { name: "Add action" }).click();
    await expect(page.getByTestId("actions-list")).toContainText(
      "Quote received",
    );

    await page.getByRole("button", { name: "Change status" }).click();
    const status = page.getByRole("dialog", { name: "Change status" });
    await status.getByRole("combobox", { name: /New status/ }).click();
    await page.getByRole("option", { name: "Approved" }).click();
    await status.getByLabel("Note (required)").fill("Approved by the chair");
    await status.getByLabel("Approved amount (dollars)").fill("1,000");
    await status.getByRole("button", { name: "Change status" }).click();
    await expect(page.getByTestId("actions-list")).toContainText(
      "Approved by the chair",
    );
    await expect(
      page.locator("header").getByText("Approved", { exact: true }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("complementary", { name: "Request details" })
        .getByText("$1,000.00"),
    ).toBeVisible();

    await page.getByRole("button", { name: "Attach document" }).click();
    const attach = page.getByRole("dialog", { name: "Attach a document" });
    await attach.locator("#document-file").setInputFiles({
      name: "invoice.pdf",
      mimeType: "application/pdf",
      buffer: PDF,
    });
    const invoice = `E2E ${unique("Invoice")}`;
    await attach.getByLabel("Title (required)").fill(invoice);
    await attach.getByRole("button", { name: "Upload and attach" }).click();
    await expect(attach).toBeHidden();
    await expect(page.getByTestId("documents-list")).toContainText(invoice);

    const ms = Date.now() - started;
    test.info().annotations.push({
      type: "timing",
      description: `finance flow: ${(ms / 1000).toFixed(1)}s`,
    });
    if (enforcesTiming()) expect(ms, "finance flow").toBeLessThan(60_000);

    // The history reads in plain language, and the database agrees with the page.
    await page.reload();
    const history = page.locator('[data-testid="changelog"]:visible');
    await expect(history).toContainText("created the request");
    await expect(history).toContainText(
      "changed status from Requested to Approved",
    );
    await expect(history).toContainText(`added the document “${invoice}”`);
    const { data: row } = await admin()
      .from("finance_requests")
      .select(
        "requested_amount_cents, approved_amount_cents, finance_statuses(kind)",
      )
      .eq("ref", ref)
      .single();
    expect(row).toMatchObject({
      requested_amount_cents: 125050,
      approved_amount_cents: 100000,
    });

    // Closing needs an outcome: the action's note is used.
    await page.getByRole("button", { name: "Change status" }).click();
    const paid = page.getByRole("dialog", { name: "Change status" });
    await paid.getByRole("combobox", { name: /New status/ }).click();
    await page.getByRole("option", { name: "Paid" }).click();
    await paid.getByLabel("Note (required)").fill("Paid by check 1042");
    await paid.getByRole("button", { name: "Change status" }).click();
    await expect(page.getByRole("heading", { name: "Outcome" })).toBeVisible();
    await expect(page.getByText("Paid by check 1042").first()).toBeVisible();
  },
);

test("edits in place, links and archive on the request page", async ({
  page,
}) => {
  const lead = await chair("edit");
  const [ref] = await requestRows(1, `E2E ${unique("Edit me")}`, lead.memberId);
  await signIn(page, lead.email, `/finance/${ref}`);

  await page.getByRole("button", { name: "Edit po or invoice" }).click();
  await page.getByRole("textbox", { name: "PO or invoice" }).fill("PO-7781");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page
      .getByRole("complementary", { name: "Request details" })
      .getByText("PO-7781"),
  ).toBeVisible();

  await page.getByRole("button", { name: "Edit due date" }).click();
  const due = page.getByRole("textbox", { name: "Due date" });
  await due.fill("1/15/2020");
  await due.blur();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page
      .getByRole("complementary", { name: "Request details" })
      .getByText("Jan 15, 2020 (overdue)"),
  ).toBeVisible();

  // Link a contact, then take the link off again.
  const contactName = `E2E ${unique("Contact")}`;
  await admin().from("contacts").insert({ ref: "", full_name: contactName });
  await page.getByRole("button", { name: "Link records" }).click();
  const picker = page.getByRole("dialog", { name: "Link records" });
  await picker.getByLabel("Search by title or paste an ID").fill(contactName);
  await picker.getByRole("button", { name: `Link ${contactName}` }).click();
  const linked = page.locator('[data-testid="linked-records"]:visible');
  await expect(linked).toContainText(contactName);
  await page
    .getByRole("button", { name: `Remove link to ${contactName}` })
    .click();
  await expect(linked).toHaveCount(0);

  await page.getByRole("button", { name: "Archive request" }).click();
  await expect(
    page.getByRole("button", { name: "Restore from archive" }),
  ).toBeVisible();
  await expect(page.locator('[data-testid="changelog"]:visible')).toContainText(
    "archived the request",
  );
});

test("the list filters, searches, pages and keeps its columns in the address", async ({
  page,
}) => {
  const lead = await chair("list");
  const tag = `E2E ${unique("Pg")}`;
  await requestRows(27, tag, lead.memberId);
  await signIn(page, lead.email, `/finance?q=${encodeURIComponent(tag)}`);
  await expect(page.getByTestId("result-count")).toContainText("27 requests");
  await expect(page.getByRole("row")).toHaveCount(26); // header + 25
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByRole("row")).toHaveCount(3); // header + 2
  await expect(page.getByText("Showing 26-27 of 27")).toBeVisible();

  // Amount range: 10,000 + i*100 cents -> $100.00 .. $126.00
  await page.goto(`/finance?q=${encodeURIComponent(tag)}&min=120&max=122`);
  await expect(page.getByTestId("result-count")).toContainText("3 requests");
  // RSO filter
  await page.goto(`/finance?q=${encodeURIComponent(tag)}&rso=robotics`);
  await expect(page.getByTestId("result-count")).toContainText("13 requests");
  // Overdue only: none are overdue
  await page.goto(`/finance?q=${encodeURIComponent(tag)}&overdue=1`);
  await expect(page.getByText("No requests match")).toBeVisible();

  // Columns are chosen in the address
  await page.goto(`/finance?q=${encodeURIComponent(tag)}&cols=title,po`);
  await expect(
    page.getByRole("columnheader", { name: "PO or invoice" }),
  ).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "RSO" })).toHaveCount(0);
});

test("the Finance pages fit a 375px phone", async ({ page }) => {
  const lead = await chair("phone");
  const tag = `E2E ${unique("Phone")}`;
  const [first] = await requestRows(3, tag, lead.memberId);
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, lead.email, `/finance?q=${encodeURIComponent(tag)}`);
  await expect(page.getByTestId("result-count")).toContainText("3 requests");
  await noSidewaysScroll(page);
  await page.goto(`/finance/${first}`);
  await expect(
    page.getByTestId("actions-list").or(page.getByText("No actions yet")),
  ).toBeVisible();
  await noSidewaysScroll(page);
  await page.goto("/finance");
  await page.getByRole("button", { name: "New request" }).click();
  await expect(
    page.getByRole("dialog", { name: "New finance request" }),
  ).toBeVisible();
  await noSidewaysScroll(page);
});

for (const theme of ["light", "dark"] as const) {
  test(`axe finds no serious issues on the Finance pages in the ${theme} theme`, async ({
    page,
  }) => {
    const lead = await chair(`axe-${theme}`);
    const [ref] = await requestRows(2, `E2E ${unique("Axe")}`, lead.memberId);
    await page.addInitScript((t) => {
      // Set after hydration, or React reports a mismatch on <html>.
      const id = setInterval(() => {
        const html = document.documentElement;
        if (!html?.dataset.hydrated) return;
        html.setAttribute("data-theme", t);
        clearInterval(id);
      }, 5);
    }, theme);
    const found: string[] = [];
    const scan = async (label: string) => {
      // Sheets fade in; scan once the motion is over.
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .map((a) => a.finished.catch(() => undefined)),
        ),
      );
      const results = await new AxeBuilder({ page }).analyze();
      for (const v of results.violations)
        if (v.impact === "serious" || v.impact === "critical")
          found.push(
            `${label}: [${v.impact}] ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
          );
    };

    await signIn(page, lead.email, "/finance");
    await expect(page.getByTestId("result-count")).toBeVisible();
    await scan("/finance");
    await page.getByRole("button", { name: "New request" }).click();
    await expect(
      page.getByRole("dialog", { name: "New finance request" }),
    ).toBeVisible();
    await scan("/finance new request sheet");
    await page.keyboard.press("Escape");
    await page.goto(`/finance/${ref}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await scan("/finance/<ref>");
    await page.getByRole("button", { name: "Change status" }).click();
    await expect(
      page.getByRole("dialog", { name: "Change status" }),
    ).toBeVisible();
    await scan("/finance/<ref> change status sheet");
    expect(found, found.join("\n")).toEqual([]);
  });
}
