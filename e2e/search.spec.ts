import { expect as baseExpect, test } from "./helpers/test";
import { enforcesTiming, PERF } from "./helpers/perf";
import type { Locator, Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  unique,
} from "./helpers/supabase";

// Task 4.2, global search and the command palette. Every test signs in as members created
// here (concurrent sign-ins of one user clash) and works on records titled "E2E ...", which
// e2e/helpers/cleanup.ts removes with everything linked to them (notebook entries included).
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

async function signIn(page: Page, email: string, next = "/") {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, position = "Caucus Senator", name?: string) {
  const email = demoEmail(`e2e-search-${who}`);
  const fullName = name ?? `E2E ${who} ${unique("m").slice(2)}`;
  const { memberId } = await createActiveMember({
    email,
    fullName,
    positionName: position,
  });
  return { email, fullName, memberId };
}

function must<T extends { error: { message: string } | null }>(result: T): T {
  if (result.error) throw new Error(result.error.message);
  return result;
}

async function seedInitiative(originatorId: string, title: string) {
  const db = admin();
  const [status, category] = await Promise.all([
    db
      .from("initiative_statuses")
      .select("id")
      .eq("label", "In Progress")
      .single(),
    db.from("categories").select("id").eq("label", "Other").single(),
  ]);
  const { data } = must(
    await db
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
      .select("id, ref, title")
      .single(),
  );
  return data!;
}

// The palette -----------------------------------------------------------------------

const palette = (page: Page) =>
  page.getByRole("dialog", { name: "Search", exact: true });
const box = (page: Page) => palette(page).getByRole("combobox");
const list = (page: Page) => palette(page).getByRole("listbox");
const option = (page: Page, name: string | RegExp) =>
  palette(page).getByRole("option", { name });

async function openPalette(page: Page) {
  await page.keyboard.press("ControlOrMeta+k");
  await expect(palette(page)).toBeVisible();
  await expect(box(page)).toBeFocused();
}

/** Types into the open palette and waits until the list answers exactly that text. */
async function search(page: Page, text: string) {
  await box(page).fill(text);
  await expect(list(page)).toHaveAttribute("data-results-for", text.trim());
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

test("typos still match names, and an ID jumps to its record", async ({
  page,
}) => {
  const me = await member("typo");
  const initiative = await seedInitiative(
    me.memberId,
    `E2E ${unique("Quiet reading rooms")}`,
  );
  await signIn(page, me.email);

  await openPalette(page);
  // Dining Services is a demo department; the typo has two n's.
  await search(page, "Dinning");
  const group = palette(page).getByRole("group", { name: "Departments" });
  await expect(
    group.getByRole("option", { name: /^DEP-\d+ Dining Services/ }),
  ).toBeVisible();

  // Lowercase and unpadded: "ini-" and the number without its leading zeros.
  const short = `ini-${Number(initiative.ref.slice(4))}`;
  await search(page, short);
  const jump = palette(page).getByRole("group", { name: "Go to record" });
  await expect(
    jump.getByRole("option", { name: new RegExp(initiative.ref) }),
  ).toBeVisible();
  // The jump is the first option, so Enter opens it.
  await expect(box(page)).toHaveAttribute(
    "aria-activedescendant",
    (await palette(page).getByRole("option").first().getAttribute("id")) ?? "",
  );
  await box(page).press("Enter");
  await expect(page).toHaveURL(new RegExp(`/initiatives/${initiative.ref}$`));
  await expect(palette(page)).toBeHidden();
});

test("keyboard: open, type, move, choose, close, and focus comes back", async ({
  page,
}) => {
  const me = await member("keys");
  await signIn(page, me.email, "/initiatives");
  const trigger = page
    .getByRole("banner")
    .getByRole("button", { name: /^Search/ });

  await trigger.focus();
  await openPalette(page);
  // Empty text offers actions (the member's tier decides which).
  await expect(
    palette(page).getByRole("group", { name: "Actions" }),
  ).toBeVisible();
  await expect(box(page)).toHaveAttribute("aria-expanded", "true");

  await search(page, "study");
  await expect(list(page).getByRole("option").first()).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const first = await list(page).getByRole("option").nth(0).getAttribute("id");
  const second = await list(page).getByRole("option").nth(1).getAttribute("id");
  await box(page).press("ArrowDown");
  await expect(box(page)).toHaveAttribute(
    "aria-activedescendant",
    second ?? "",
  );
  await expect(list(page).getByRole("option").nth(1)).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await box(page).press("ArrowUp");
  await expect(box(page)).toHaveAttribute("aria-activedescendant", first ?? "");

  // Escape closes and puts focus back where it was.
  await box(page).press("Escape");
  await expect(palette(page)).toBeHidden();
  await expect(trigger).toBeFocused();

  // Choose with the keyboard alone: down to the second result, Enter, and the page changes.
  await openPalette(page);
  await search(page, "textbook");
  const url = page.url();
  await box(page).press("ArrowDown");
  await box(page).press("Enter");
  await expect(palette(page)).toBeHidden();
  await expect(page).not.toHaveURL(url);
});

test("actions open the quick-action sheet, pre-linked to the record on screen", async ({
  page,
}) => {
  const me = await member("action");
  const initiative = await seedInitiative(
    me.memberId,
    `E2E ${unique("Late night shuttle")}`,
  );
  await signIn(page, me.email, `/initiatives/${initiative.ref}`);

  await openPalette(page);
  await search(page, "log comm");
  const actions = palette(page).getByRole("group", { name: "Actions" });
  await expect(
    actions.getByRole("option", { name: /Log communication/ }),
  ).toBeVisible();
  await box(page).press("Enter");
  const sheet = page.getByRole("dialog", { name: "Log communication" });
  await expect(sheet).toBeVisible();
  await expect(palette(page)).toBeHidden();
  await expect(
    sheet.getByRole("button", { name: `Unlink ${initiative.ref}` }),
  ).toBeVisible();
});

test("a viewer is not offered actions their tier cannot use", async ({
  page,
}) => {
  const viewer = await member("viewer", "SGA Advisor");
  await signIn(page, viewer.email);
  await openPalette(page);
  await search(page, "log comm");
  await expect(option(page, /Log communication/)).toHaveCount(0);
  await expect(option(page, /New initiative/)).toHaveCount(0);
});

test("recent items list the records you opened, for you only", async ({
  page,
  browser,
}) => {
  const me = await member("recent");
  const other = await member("norecent");
  const initiative = await seedInitiative(
    me.memberId,
    `E2E ${unique("Bike lane survey")}`,
  );
  await signIn(page, me.email, `/initiatives/${initiative.ref}`);
  await expect(
    page.getByRole("heading", { level: 1, name: initiative.title }),
  ).toBeVisible();
  // The page is remembered a moment after it renders.
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.entries(localStorage)
          .filter(([key]) => key.startsWith("sga.recent."))
          .map(([, value]) => value)
          .join(""),
      ),
    )
    .toContain(initiative.ref);

  await page.goto("/communications");
  await openPalette(page);
  const recent = palette(page).getByRole("group", { name: "Recent" });
  await expect(
    recent.getByRole("option", { name: new RegExp(initiative.ref) }),
  ).toBeVisible();
  await recent
    .getByRole("option", { name: new RegExp(initiative.ref) })
    .click();
  await expect(page).toHaveURL(new RegExp(`/initiatives/${initiative.ref}$`));

  // Another member in another browser has their own (empty) list.
  const context = await browser.newContext();
  const second = await context.newPage();
  await signIn(second, other.email, "/communications");
  await openPalette(second);
  await expect(
    palette(second).getByRole("group", { name: "Recent" }),
  ).toHaveCount(0);
  await context.close();
});

test("results are what the member may read: no private documents, deactivated members or archived records", async ({
  page,
}) => {
  const db = admin();
  const reader = await member("reader");
  const author = await member("author");
  const tag = unique("zq").replace("-", "");

  // A deactivated and an active member, an archived and a live department.
  const gone = await member("gone", "Caucus Senator", `E2E gone ${tag}`);
  must(
    await db
      .from("members")
      .update({
        status: "deactivated",
        deactivated_at: new Date().toISOString(),
      })
      .eq("id", gone.memberId),
  );
  await member("here", "Caucus Senator", `E2E here ${tag}`);
  must(
    await db.from("departments").insert([
      { ref: "", name: `E2E Annex ${tag} live`, is_archived: false },
      { ref: "", name: `E2E Annex ${tag} closed`, is_archived: true },
    ]),
  );

  // A document attached to an initiative, and one nobody attached.
  const initiative = await seedInitiative(
    author.memberId,
    `E2E ${unique("Shuttle map")}`,
  );
  const docs = must(
    await db
      .from("documents")
      .insert([
        {
          title: `E2E Agenda ${tag}`,
          kind: "link",
          url: "https://example.edu/agenda",
          uploaded_by: author.memberId,
        },
        {
          title: `E2E Private draft ${tag}`,
          kind: "link",
          url: "https://example.edu/draft",
          uploaded_by: author.memberId,
        },
      ])
      .select("id, title"),
  ).data!;
  const attached = docs.find((d) => d.title.includes("Agenda"))!;
  must(
    await db.from("record_links").insert({
      a_type: "initiative",
      a_id: initiative.id,
      b_type: "document",
      b_id: attached.id,
    }),
  );

  await signIn(page, reader.email);
  await openPalette(page);

  await search(page, `E2E here ${tag}`);
  await expect(option(page, new RegExp(`E2E here ${tag}`))).toBeVisible();
  await search(page, `E2E gone ${tag}`);
  await expect(option(page, new RegExp(`E2E gone ${tag}`))).toHaveCount(0);

  await search(page, `Annex ${tag}`);
  await expect(option(page, /live/)).toBeVisible();
  await expect(option(page, /closed/)).toHaveCount(0);

  await search(page, `Agenda ${tag}`);
  await expect(option(page, new RegExp(`Agenda ${tag}`))).toBeVisible();
  await search(page, `Private draft ${tag}`);
  await expect(option(page, new RegExp(`Private draft ${tag}`))).toHaveCount(0);
  await expect(palette(page)).toContainText("Nothing matches");
});

test("no one finds a notebook entry, personal or shared, not even Leadership", async ({
  page,
  browser,
}) => {
  const db = admin();
  const owner = await member("nbowner");
  const leader = await member("nbleader", "President");
  const tag = unique("zqnote").replace("-", "");
  must(
    await db.from("notebook_entries").insert([
      {
        owner_id: owner.memberId,
        visibility: "personal",
        title: `Personal ${tag}`,
        body: `private body ${tag}`,
      },
      {
        owner_id: owner.memberId,
        visibility: "shared",
        title: `Shared ${tag}`,
        body: `shared body ${tag}`,
      },
    ]),
  );

  // Leadership reads shared entries in the notebook, but search never lists any entry.
  await signIn(page, leader.email);
  await openPalette(page);
  for (const text of [`Personal ${tag}`, `Shared ${tag}`, `body ${tag}`, tag]) {
    await search(page, text);
    await expect(palette(page).getByRole("option")).toHaveCount(0);
    await expect(palette(page)).toContainText("Nothing matches");
  }

  // Nor does the owner find their own entries through search.
  const context = await browser.newContext();
  const ownerPage = await context.newPage();
  await signIn(ownerPage, owner.email);
  await openPalette(ownerPage);
  await search(ownerPage, `Personal ${tag}`);
  await expect(palette(ownerPage).getByRole("option")).toHaveCount(0);
  await context.close();
});

test(
  "the palette answers in well under 300ms (median of several searches)",
  PERF,
  async ({ page }) => {
    const me = await member("speed");
    await signIn(page, me.email);
    await openPalette(page);

    const queries = [
      "Dinning",
      "textbook",
      "study",
      "Acadmic",
      "allergen",
      "housing",
      "finance",
      "mental health",
      "ini-12",
    ];
    // The first search warms the route (the dev server compiles it on first use).
    await search(page, "warm");
    await search(page, "study");
    const timings: number[] = [];
    for (const query of queries) {
      const started = Date.now();
      await search(page, query);
      timings.push(Date.now() - started);
      await expect(list(page).getByRole("option").first()).toBeVisible();
    }
    const sorted = [...timings].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    console.log(
      `palette timings (ms): ${timings.join(", ")}; median ${median}`,
    );
    if (enforcesTiming()) expect(median).toBeLessThan(300);
  },
);

test("the palette fits a 375px phone without sideways scroll", async ({
  page,
}) => {
  const me = await member("phone");
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, me.email);
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Search" })
    .click();
  await expect(palette(page)).toBeVisible();
  await expect(box(page)).toBeFocused();

  await search(page, "study");
  await expect(list(page).getByRole("option").first()).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  const fits = async (locator: Locator) =>
    locator.evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(await fits(palette(page))).toBe(true);
  expect(await fits(list(page))).toBe(true);
  const size = await palette(page).boundingBox();
  expect(Math.round(size!.width)).toBeLessThanOrEqual(375);

  // Cancel closes it without a keyboard.
  await palette(page).getByRole("button", { name: "Cancel" }).click();
  await expect(palette(page)).toBeHidden();
});
