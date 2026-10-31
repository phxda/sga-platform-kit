import { expect as baseExpect, test } from "./helpers/test";
import { enforcesTiming, PERF } from "./helpers/perf";
import type { Locator, Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  unique,
} from "./helpers/supabase";

// Task 3.12, the "Before you reach out" panel. Every test signs in as a member created here
// (demo users are taken by other specs). The timing test reads the seeded demo contacts
// (read-only); the page tests build their own "E2E ..." department, contact, members and
// communications, which e2e/helpers/cleanup.ts removes.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, position = "Caucus Senator") {
  const email = demoEmail(`e2e-reach-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const { memberId } = await createActiveMember({
    email,
    fullName,
    positionName: position,
  });
  return { email, fullName, memberId };
}

async function lookup(
  table: "communication_channels" | "communication_statuses",
  label: string,
) {
  const { data } = await admin()
    .from(table)
    .select("id")
    .eq("label", label)
    .single();
  return data!.id;
}

/** Seeding must not fail silently: a missing row would read as a wrong panel. */
function must<T extends { error: unknown }>(result: T): T {
  if (result.error) throw result.error;
  return result;
}

const panel = (scope: Page | Locator) =>
  scope.locator('[data-testid="outreach-panel"]:visible');

/**
 * Picks the contact in the open log form and returns how long the panel took to appear,
 * measured inside the page from the pointer going down on the option to the panel for
 * that contact being on screen. Also reports whether a skeleton showed in between.
 */
async function pickAndTime(
  page: Page,
  sheet: Locator,
  name: string,
  optionName: RegExp,
) {
  const first = name.split(" ")[0];
  const combobox = sheet.getByRole("combobox", { name: /Who did you contact/ });
  await combobox.fill(name);
  const option = sheet.getByRole("option", { name: optionName });
  await expect(option).toBeVisible();
  await page.evaluate((heading) => {
    const w = window as unknown as {
      __outreach?: Promise<{ ms: number; skeleton: boolean }>;
    };
    let t0 = 0;
    let skeleton = false;
    w.__outreach = new Promise((resolve) => {
      document.addEventListener(
        "pointerdown",
        (event) => {
          if ((event.target as Element).closest('[role="option"]'))
            t0 = performance.now();
        },
        { capture: true },
      );
      const done = () => {
        if (!t0) return;
        if (document.querySelector('[data-testid="outreach-skeleton"]'))
          skeleton = true;
        for (const el of document.querySelectorAll(
          '[data-testid="outreach-panel"]',
        )) {
          if (el.getClientRects().length && el.textContent?.includes(heading)) {
            observer.disconnect();
            resolve({ ms: performance.now() - t0, skeleton });
          }
        }
      };
      const observer = new MutationObserver(done);
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
  }, `Before you reach out to ${first}`);
  await option.click();
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __outreach: Promise<{ ms: number; skeleton: boolean }>;
        }
      ).__outreach,
  );
}

test(
  "picking a contact in the log form shows the panel within 500 ms on demo data, without leaving the form",
  PERF,
  async ({ page }) => {
    const me = await member("timing");
    await signIn(page, me.email, "/communications");
    await page
      .getByRole("main")
      .getByRole("button", { name: "Log communication" })
      .first()
      .click();
    const sheet = page.getByRole("dialog", { name: "Log communication" });
    await expect(sheet).toBeVisible();
    await sheet
      .getByLabel("Subject and purpose")
      .fill("E2E typed before picking");

    // The first Server Action call on a cold dev server compiles it; that is not what the
    // 500 ms is about, so take one throwaway pick first.
    const grace = /Grace Oduya.*Registrar/;
    const devHolm = /Dev Holm.*Dining/;
    await pickAndTime(page, sheet, "Grace Oduya", grace);

    // Then time five picks. The dev server shares this machine with other browsers and a
    // compiler, so one slow sample says little about the feature; the typical pick must be
    // under 500 ms, and every pick must show a skeleton first and then the panel.
    const samples: number[] = [];
    for (const [name, option] of [
      ["Dev Holm", devHolm],
      ["Grace Oduya", grace],
      ["Dev Holm", devHolm],
      ["Grace Oduya", grace],
      ["Dev Holm", devHolm],
    ] as const) {
      const picked = await pickAndTime(page, sheet, name, option);
      expect(picked.skeleton).toBe(true);
      samples.push(picked.ms);
    }
    const median = [...samples].sort((a, b) => a - b)[2];
    test.info().annotations.push({
      type: "panel ms",
      description: samples.map((ms) => ms.toFixed(0)).join(", "),
    });
    if (enforcesTiming()) expect(median).toBeLessThan(500);

    const content = panel(sheet);
    await expect(
      content.getByRole("heading", { name: "Before you reach out to Dev" }),
    ).toBeVisible();
    // Who has talked to them, with their institutional roles; what was discussed; initiatives.
    await expect(content.getByTestId("outreach-members")).toContainText(
      "Avery Quinn",
    );
    await expect(content.getByTestId("outreach-members")).toContainText(
      "President",
    );
    await expect(content.getByTestId("outreach-topics")).toContainText(
      "Late-night shuttle schedule",
    );
    await expect(content.getByTestId("outreach-initiatives")).toContainText(
      "INI-",
    );
    // The current relationship owner, held through the department.
    await expect(content.getByTestId("outreach-owners")).toContainText(
      "Marcus Bell",
    );
    await expect(content.getByTestId("outreach-owners")).toContainText(
      "Departmental liaison",
    );
    await expect(content.getByTestId("outreach-owners")).toContainText(
      "through the department",
    );

    // Still in the form: nothing typed was lost, and the dialog is open on the same page.
    await expect(page).toHaveURL(/\/communications$/);
    await expect(sheet.getByLabel("Subject and purpose")).toHaveValue(
      "E2E typed before picking",
    );

    // Choosing someone else replaces the panel rather than adding a second one.
    await pickAndTime(page, sheet, "Grace Oduya", grace);
    await expect(
      panel(sheet).getByRole("heading", {
        name: "Before you reach out to Grace",
      }),
    ).toBeVisible();
    await expect(panel(sheet)).toHaveCount(1);
  },
);

test("the log form on a phone: the panel fits at 375px", async ({ page }) => {
  const me = await member("phone");
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, me.email, "/communications");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Log communication" })
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: "Log communication" });
  await expect(sheet).toBeVisible();
  await sheet
    .getByRole("combobox", { name: /Who did you contact/ })
    .fill("Dev Holm");
  await sheet.getByRole("option", { name: /Dev Holm.*Dining/ }).click();
  await expect(panel(sheet)).toBeVisible();
  const overflow = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')!;
    return {
      page: document.documentElement.scrollWidth - window.innerWidth,
      dialog: dialog.scrollWidth - dialog.clientWidth,
    };
  });
  expect(overflow.page).toBeLessThanOrEqual(0);
  expect(overflow.dialog).toBeLessThanOrEqual(0);
});

test("contact and department pages show who has talked to them, topics, initiatives, the latest response, open commitments and the owner", async ({
  page,
}) => {
  const db = admin();
  const [viewer, ana, ben] = await Promise.all([
    member("viewer"),
    member("ana"),
    member("ben"),
  ]);
  const { data: dep } = await db
    .from("departments")
    .insert({ ref: "", name: unique("E2E Reach Office"), kind: "office" })
    .select("id, ref, name")
    .single();
  const { data: contact } = await db
    .from("contacts")
    .insert({
      ref: "",
      full_name: `E2E ${unique("Reach")} Person`,
      title: "Registrar",
      department_id: dep!.id,
    })
    .select("id, ref, full_name")
    .single();
  const { data: loneContact } = await db
    .from("contacts")
    .insert({ ref: "", full_name: `E2E ${unique("Nobody")} Yet` })
    .select("id, ref, full_name")
    .single();
  // Ana owns the department relationship as its liaison.
  must(
    await db.from("relationship_owners").insert({
      member_id: ana.memberId,
      department_id: dep!.id,
      role_label: "E2E Student Services liaison",
    }),
  );

  const [channel, status] = await Promise.all([
    lookup("communication_channels", "Email"),
    lookup("communication_statuses", "Awaiting response"),
  ]);
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString();
  async function comm(responsible: string, subject: string, daysAgo: number) {
    const { data } = await db
      .from("communications")
      .insert({
        ref: "",
        contact_id: contact!.id,
        responsible_member_id: responsible,
        channel_id: channel,
        status_id: status,
        subject,
        summary: "Created by an end-to-end test.",
        occurred_at: day(-daysAgo),
      })
      .select("id, ref")
      .single();
    return data!;
  }
  const first = await comm(ana.memberId, "E2E Reading room hours", 30);
  const second = await comm(ben.memberId, "E2E Exam week extensions", 4);
  must(
    await db.from("communication_responses").insert([
      {
        communication_id: first.id,
        responder_contact_id: contact!.id,
        summary: "E2E older reply about the hours.",
        received_at: day(-20),
      },
      {
        communication_id: second.id,
        responder_contact_id: contact!.id,
        summary: "E2E latest reply: we will confirm extensions next week.",
        received_at: day(-1),
      },
    ]),
  );
  must(
    await db.from("communication_commitments").insert([
      {
        communication_id: first.id,
        party: "external",
        description: "E2E send the cost estimate",
        due_date: day(-6).slice(0, 10),
        status: "open",
      },
      {
        communication_id: second.id,
        party: "sga",
        description: "E2E send the proposal",
        due_date: day(10).slice(0, 10),
        status: "open",
      },
      {
        communication_id: second.id,
        party: "sga",
        description: "E2E already sent the agenda",
        due_date: null,
        status: "fulfilled",
      },
    ]),
  );
  const [{ data: iniStatus }, { data: category }] = await Promise.all([
    db
      .from("initiative_statuses")
      .select("id")
      .eq("label", "In Progress")
      .single(),
    db.from("categories").select("id").eq("label", "Other").single(),
  ]);
  const { data: initiative } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title: unique("E2E Reading room initiative"),
      description: "Created by an end-to-end test.",
      originating_member_id: ana.memberId,
      category_id: category!.id,
      status_id: iniStatus!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id, ref, title")
    .single();
  must(
    await db.from("record_links").insert({
      a_type: "initiative",
      a_id: initiative!.id,
      b_type: "communication",
      b_id: first.id,
    }),
  );

  // The contact's page.
  await signIn(page, viewer.email, `/contacts/${contact!.ref}`);
  const brief = panel(page);
  await expect(
    brief.getByRole("heading", { name: /Before you reach out to E2E/ }),
  ).toBeVisible();
  const members = brief.getByTestId("outreach-members");
  await expect(members).toContainText(ana.fullName);
  await expect(members).toContainText(ben.fullName);
  // Ana's relationship role (through the department) and her position both show.
  await expect(members).toContainText("E2E Student Services liaison");
  await expect(members).toContainText("Caucus Senator");
  // Most recent conversation first.
  const text = await members.innerText();
  expect(text.indexOf(ben.fullName)).toBeLessThan(text.indexOf(ana.fullName));
  await expect(brief.getByTestId("outreach-topics")).toContainText(
    "E2E Reading room hours",
  );
  await expect(brief.getByTestId("outreach-topics")).toContainText(
    "E2E Exam week extensions",
  );
  await expect(brief.getByTestId("outreach-initiatives")).toContainText(
    initiative!.ref,
  );
  const response = brief.getByTestId("outreach-response");
  await expect(response).toContainText("E2E latest reply");
  await expect(response).not.toContainText("older reply");
  const commitments = brief.getByTestId("outreach-commitments");
  await expect(commitments).toContainText("E2E send the cost estimate");
  await expect(commitments).toContainText("They committed");
  await expect(commitments).toContainText("Was due");
  await expect(commitments).toContainText("E2E send the proposal");
  await expect(commitments).not.toContainText("already sent the agenda");
  const owners = brief.getByTestId("outreach-owners");
  await expect(owners).toContainText(ana.fullName);
  await expect(owners).toContainText("E2E Student Services liaison");
  // The full history is one link away on the same page.
  await brief.getByRole("link", { name: "All 2 communications" }).click();
  await expect(page).toHaveURL(/#history$/);

  // The department's page tells the same story from the department's side.
  await page.goto(`/departments/${dep!.ref}`);
  const depBrief = panel(page);
  await expect(
    depBrief.getByRole("heading", {
      name: `Before you reach out to ${dep!.name}`,
    }),
  ).toBeVisible();
  await expect(depBrief.getByTestId("outreach-members")).toContainText(
    ana.fullName,
  );
  await expect(depBrief.getByTestId("outreach-response")).toContainText(
    "E2E latest reply",
  );
  await expect(depBrief.getByTestId("outreach-commitments")).toContainText(
    "E2E send the proposal",
  );
  await expect(depBrief.getByTestId("outreach-owners")).toContainText(
    "E2E Student Services liaison",
  );
  await expect(depBrief.getByTestId("outreach-owners")).not.toContainText(
    "through the department",
  );

  // A contact nobody has spoken to yet says so, instead of an empty panel.
  await page.goto(`/contacts/${loneContact!.ref}`);
  const lone = panel(page);
  await expect(lone.getByTestId("outreach-members")).toContainText(
    "Nobody from SGA has logged a conversation yet.",
  );
  await expect(lone.getByTestId("outreach-commitments")).toContainText(
    "Nothing outstanding.",
  );

  // 375px: no sideways scroll on the page with the fullest panel.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/contacts/${contact!.ref}`);
  await expect(panel(page)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("opened over a department, the log form shows that department's panel until a contact is chosen", async ({
  page,
}) => {
  const db = admin();
  const me = await member("form");
  const { data: dep } = await db
    .from("departments")
    .insert({ ref: "", name: unique("E2E Form Office"), kind: "office" })
    .select("id, ref, name")
    .single();
  const { data: contact } = await db
    .from("contacts")
    .insert({
      ref: "",
      full_name: `E2E ${unique("Form")} Contact`,
      department_id: dep!.id,
    })
    .select("id, ref, full_name")
    .single();
  await signIn(page, me.email, `/departments/${dep!.ref}`);
  await page
    .getByRole("main")
    .getByRole("button", { name: "Log communication" })
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: "Log communication" });
  await expect(sheet).toBeVisible();
  await expect(
    panel(sheet).getByRole("heading", {
      name: `Before you reach out to ${dep!.name}`,
    }),
  ).toBeVisible();

  await sheet
    .getByRole("combobox", { name: /Who did you contact/ })
    .fill(contact!.full_name);
  await sheet
    .getByRole("option", { name: new RegExp(contact!.full_name) })
    .click();
  await expect(
    panel(sheet).getByRole("heading", {
      name: /Before you reach out to E2E/,
    }),
  ).toBeVisible();
  await expect(panel(sheet)).toHaveCount(1);
  // Its link to the page opens a new tab, so the form is never left.
  await expect(
    sheet.getByRole("link", { name: /page in a new tab/ }),
  ).toHaveAttribute("target", "_blank");
});
