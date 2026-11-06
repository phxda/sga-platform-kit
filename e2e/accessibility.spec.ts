import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect as baseExpect, test } from "./helpers/test";
import {
  admin,
  createActiveMember,
  createInvitation,
  demoEmail,
  ensureCommittee,
  ensurePosition,
  unique,
} from "./helpers/supabase";

// Task 10.2, the accessibility audit. axe runs on every page in both themes, on the open
// state of the overlays too (quick actions, search, notifications, the filter bar) and at a
// phone width. The test fails on any serious or critical finding. It only reads: it signs in
// as a leadership member made here (named "E2E ..." so e2e/helpers/cleanup.ts removes it),
// opens the records the demo seed already has, and touches no shared setting.
const expect = baseExpect.configure({ timeout: 20_000 });
test.setTimeout(480_000);
// One sign-in, one worker: the scans below share the member and its session.
test.describe.configure({ mode: "default" });

type Refs = {
  initiative: string;
  communication: string;
  contact: string;
  department: string;
  decision: string;
  committee: string;
  member: string;
  report: string;
  invitation: string;
  finance: string;
  minutes: string;
  minutesCommittee: string;
};

let refs: Refs;
let email: string;
let welcomeEmail: string;

async function first(table: string, column = "ref") {
  const { data, error } = await admin()
    .from(table as "initiatives")
    .select(column)
    .order(column)
    .limit(1)
    .single();
  if (error) throw error;
  return (data as unknown as Record<string, string>)[column];
}

test.beforeAll(async () => {
  await ensurePosition("E2E A11y Leadership", "leadership", {
    group: "executive",
  });
  await ensurePosition("E2E A11y Newcomer", "senator");
  email = demoEmail("e2e-a11y");
  const created = await createActiveMember({
    email,
    fullName: `E2E A11y ${unique("m").slice(2)}`,
    positionName: "E2E A11y Leadership",
  });
  welcomeEmail = demoEmail("e2e-a11y-new");
  await createActiveMember({
    email: welcomeEmail,
    fullName: `E2E A11y New ${unique("m").slice(2)}`,
    positionName: "E2E A11y Newcomer",
    confirmed: false,
  });
  const db = admin();
  const { data: report, error } = await db
    .from("saved_reports")
    .insert({
      owner_id: created.memberId,
      name: `E2E A11y report ${unique("r")}`,
      definition: {
        version: 1,
        entity: "initiatives",
        mode: "summary",
        groupBy: [{ field: "status" }],
        measures: [{ fn: "count" }],
      },
    })
    .select("id")
    .single();
  if (error) throw error;
  const invitation = await createInvitation({
    email: `${unique("a11y-invitee")}@e2e.example.edu`,
    positionName: "E2E A11y Newcomer",
  });
  // The local database may have no finance demo rows: make one ("E2E ..." is cleaned up).
  const { data: financeStatus } = await db
    .from("finance_statuses")
    .select("id")
    .eq("is_default", true)
    .single();
  const { data: financeRequest, error: financeError } = await db
    .from("finance_requests")
    .insert({
      ref: "",
      title: `E2E A11y finance ${unique("f")}`,
      description: "Created by the accessibility audit.",
      requested_amount_cents: 5_000,
      status_id: financeStatus!.id,
      status_changed_at: new Date().toISOString(),
      sga_contact_member_id: created.memberId,
    })
    .select("ref")
    .single();
  if (financeError) throw financeError;
  // Minutes with one pending suggestion in a committee of their own.
  const minutesTag = unique("a").slice(2);
  const minutesCommittee = await ensureCommittee(
    `E2E A11y Minutes ${minutesTag}`,
    `e2e-a11y-minutes-${minutesTag.toLowerCase()}`,
  );
  const { data: minutesRow, error: minutesError } = await db
    .from("meeting_minutes")
    .insert({
      committee_id: minutesCommittee,
      meeting_date: "2026-11-01",
      title: `E2E A11y minutes ${minutesTag}`,
      pasted_text: "TASK: nothing",
      model: "e2e-minutes-model",
      uploaded_by: created.memberId,
    })
    .select("id")
    .single();
  if (minutesError) throw minutesError;
  const { error: suggestionError } = await db
    .from("minutes_suggestions")
    .insert([
      {
        minutes_id: minutesRow!.id,
        kind: "task",
        title: `E2E A11y item ${minutesTag}`,
        description: "A pending item.",
      },
    ]);
  if (suggestionError) throw suggestionError;
  refs = {
    minutes: minutesRow!.id,
    minutesCommittee,
    finance: financeRequest!.ref,
    initiative: await first("initiatives"),
    communication: await first("communications"),
    contact: await first("contacts"),
    department: await first("departments"),
    decision: await first("decisions"),
    committee: await first("committees", "id"),
    member: await first("members", "id"),
    report: report.id,
    invitation: invitation.token,
  };
});

async function signIn(page: Page, who: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(who)}&next=${encodeURIComponent(next)}`,
  );
}

/** Serious and critical axe findings on the page as it is now, as readable lines. */
async function findings(page: Page, label: string) {
  // A sheet or dialog fades in; axe reads colours mid-fade as low contrast. Scan once the
  // motion is over (and a form is no longer "Loading the form").
  await expect(page.getByText("Loading the form")).toHaveCount(0);
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document.getAnimations().map((a) => a.finished.catch(() => undefined)),
      ),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]),
  );
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${label}: [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length}) ${v.nodes
          .map(
            (n) =>
              `${n.target.join(" ")} :: ${n.failureSummary?.split("\n").slice(1, 2).join("")}`,
          )
          .join(" | ")}`,
    );
}

/** The page has rendered: past the loading skeletons and the dev overlay's compile pause. */
async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(
    page.locator("main, [role=main], form, h1").first(),
  ).toBeVisible();
}

const SIGNED_OUT = ["/sign-in"];

function signedInPages(r: Refs) {
  return [
    "/account",
    "/my-work",
    "/",
    "/initiatives",
    "/initiatives?view=kanban",
    "/initiatives?view=completed",
    "/initiatives/new",
    `/initiatives/${r.initiative}`,
    `/initiatives/${r.initiative}/edit`,
    "/communications",
    `/communications/${r.communication}`,
    "/committees",
    `/committees/${r.committee}`,
    "/members",
    `/members/${r.member}`,
    "/contacts",
    "/contacts?view=organizations",
    "/contacts/new",
    `/contacts/${r.contact}`,
    `/contacts/${r.contact}/edit`,
    "/departments/new",
    `/departments/${r.department}`,
    `/departments/${r.department}/edit`,
    "/decisions",
    "/decisions/new",
    `/decisions/${r.decision}`,
    `/decisions/${r.decision}/edit`,
    "/calendar",
    "/finance",
    `/finance/${r.finance}`,
    "/minutes/new",
    `/minutes/${r.minutes}`,
    `/committees/${r.minutesCommittee}?tab=minutes`,
    "/reports",
    "/reports?report=senator",
    "/reports?report=committee",
    "/reports/builder",
    `/reports/builder/${r.report}`,
    "/report-records",
    "/settings",
    "/settings/members",
    "/settings/positions",
    "/settings/lists",
    "/settings/custom-fields",
    "/settings/reminders",
    "/settings/branding",
    "/settings/autofill",
    "/not-a-page",
  ];
}

for (const theme of ["light", "dark"] as const) {
  test(`axe finds no serious issues on any page in the ${theme} theme`, async ({
    page,
  }) => {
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

    for (const path of SIGNED_OUT) {
      await page.goto(path);
      await settle(page);
      found.push(...(await findings(page, path)));
    }
    await page.goto(`/invite/${refs.invitation}`);
    await settle(page);
    found.push(...(await findings(page, "/invite/<valid>")));
    await page.goto("/invite/not-a-real-token");
    await settle(page);
    found.push(...(await findings(page, "/invite/<invalid>")));

    // A member who has not confirmed their profile lands on the welcome page.
    await signIn(page, welcomeEmail, "/welcome");
    await settle(page);
    found.push(...(await findings(page, "/welcome")));

    await signIn(page, email, "/account");
    for (const path of signedInPages(refs)) {
      await page.goto(path);
      await settle(page);
      found.push(...(await findings(page, path)));
    }
    expect(found, found.join("\n")).toEqual([]);
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`axe finds no serious issues in open overlays and on a phone in the ${theme} theme`, async ({
    page,
  }) => {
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
    await signIn(page, email, "/initiatives");
    await settle(page);

    // Quick actions menu, then each form in its sheet.
    const newButton = page.getByRole("banner").getByRole("button", {
      name: /^New/,
    });
    const menu = page.getByRole("dialog", { name: "New", exact: true });
    await newButton.click();
    await expect(menu).toBeVisible();
    found.push(...(await findings(page, "quick-actions menu")));
    await menu.getByRole("button", { name: "Close" }).click();
    await expect(menu).toBeHidden();

    for (const [action, sheetName] of [
      ["New initiative", "New initiative"],
      ["Log communication", "Log communication"],
      ["Add contact", "Add contact"],
      ["Record decision", "Record decision"],
      ["Post update", "Post update"],
      ["Add follow-up", "Add follow-up"],
      ["Record meeting outcome", "Record meeting outcome"],
      ["Upload or link document", "Attach a document"],
      ["Upload minutes", "Upload minutes"],
    ]) {
      await newButton.click();
      await menu
        .getByRole("button", { name: new RegExp(`^${action}`) })
        .click();
      const sheet = page.getByRole("dialog", { name: sheetName });
      await expect(sheet).toBeVisible();
      await page.waitForLoadState("networkidle");
      found.push(...(await findings(page, `sheet: ${action}`)));
      await sheet.getByRole("button", { name: "Close" }).click();
      await expect(sheet).toBeHidden();
    }

    // The command palette.
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("dialog")).toBeVisible();
    found.push(...(await findings(page, "search palette")));
    await page.keyboard.press("Escape");

    // Notifications.
    await page.getByRole("button", { name: /^Notifications/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    found.push(...(await findings(page, "notifications")));
    await page.keyboard.press("Escape");

    // A phone: the shell's compact navigation and a few dense pages.
    await page.setViewportSize({ width: 375, height: 812 });
    for (const path of [
      "/",
      "/initiatives",
      "/initiatives?view=kanban",
      `/initiatives/${refs.initiative}`,
      "/communications",
      "/calendar",
      "/minutes/new",
      `/minutes/${refs.minutes}`,
      `/committees/${refs.minutesCommittee}?tab=minutes`,
      "/reports",
      "/reports/builder",
      "/settings/positions",
    ]) {
      await page.goto(path);
      await settle(page);
      found.push(...(await findings(page, `phone ${path}`)));
    }
    expect(found, found.join("\n")).toEqual([]);
  });
}

test("status is never shown by colour alone: every status glyph sits beside its label", async ({
  page,
}) => {
  await signIn(page, email, "/");
  const unlabelled: string[] = [];
  let glyphs = 0;
  for (const path of [
    "/",
    "/my-work",
    "/initiatives",
    "/initiatives?view=kanban",
    "/initiatives?view=completed",
    `/initiatives/${refs.initiative}`,
    "/communications",
    `/communications/${refs.communication}`,
    "/calendar",
  ]) {
    await page.goto(path);
    await settle(page);
    const result = await page.evaluate(() => {
      const bad: string[] = [];
      const all = [...document.querySelectorAll("svg[data-glyph]")];
      for (const svg of all) {
        // The label is in the glyph's wrapper or the control around it.
        let node: Element | null = svg.parentElement;
        let found = false;
        for (
          let depth = 0;
          depth < 3 && node;
          depth++, node = node.parentElement
        ) {
          const text = (node.textContent ?? "").trim();
          if (text.length > 0) {
            found = true;
            break;
          }
        }
        if (!found) bad.push(svg.getAttribute("data-glyph") ?? "?");
      }
      return { total: all.length, bad };
    });
    glyphs += result.total;
    unlabelled.push(
      ...result.bad.map((g) => `${path}: ${g} glyph without a label`),
    );
  }
  expect(glyphs, "status glyphs were found on the pages").toBeGreaterThan(20);
  expect(unlabelled).toEqual([]);

  // The stacked status bar is an image with a text alternative and a legend of labelled badges.
  await page.goto("/");
  await settle(page);
  const bar = page.getByRole("img", { name: /^Initiatives by status:/ });
  await expect(bar).toBeVisible();
  const legend = page.getByTestId("status-legend");
  await expect(legend.locator("svg[data-glyph]").first()).toBeVisible();
  await expect(legend).toContainText(/\w/);
});
