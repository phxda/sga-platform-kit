import { expect, test } from "./helpers/test";
import type { Page } from "@playwright/test";

/**
 * Task 2.3: each tier sees exactly its tabs, forbidden URLs show the access page, and
 * nothing scrolls sideways at 375px. Demo users come from supabase/seed/demo.sql.
 */

// Demo sign-ins for one user must not overlap, so the file runs in order.
test.describe.configure({ mode: "serial" });

const ALL = [
  "Home Dashboard",
  "Initiatives",
  "Communications",
  "Committees",
  "Contacts and Departments",
  "Reports and Analytics",
  "Calendar and Follow-Ups",
  "Finance",
  "Settings and Administration",
];
const WITHOUT_ADMIN = ALL.filter(
  (tab) =>
    tab !== "Reports and Analytics" &&
    tab !== "Settings and Administration" &&
    tab !== "Finance",
);
// Finance shows to Leadership and to anyone holding a Finance committee position.
const WITH_FINANCE = [...WITHOUT_ADMIN, "Finance"];

const TIERS = [
  { tier: "viewer", email: "seed.advisor", tabs: WITHOUT_ADMIN },
  { tier: "executive", email: "seed.treasurer", tabs: WITHOUT_ADMIN },
  { tier: "senator", email: "seed.senator.ksas", tabs: WITHOUT_ADMIN },
  {
    tier: "committee lead",
    email: "seed.chair.finance",
    tabs: WITH_FINANCE,
  },
  { tier: "leadership", email: "seed.president", tabs: ALL },
];

async function signInAs(page: Page, local: string, next = "/") {
  const response = await page.goto(
    `/dev/sign-in?email=${local}@demo.sga.test&next=${encodeURIComponent(next)}`,
  );
  expect(response?.ok()).toBe(true);
}

const sidebarTabs = (page: Page) =>
  page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link")
    .allInnerTexts();

for (const { tier, email, tabs } of TIERS) {
  test(`${tier} sees exactly its tabs`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await signInAs(page, email);
    await expect(
      page.getByRole("heading", { level: 1, name: "Home Dashboard" }),
    ).toBeVisible();
    expect((await sidebarTabs(page)).map((t) => t.trim())).toEqual(tabs);
  });
}

test("forbidden URLs show the access page, allowed ones do not", async ({
  page,
}) => {
  await signInAs(page, "seed.senator.ksas");
  for (const path of ["/reports", "/settings", "/settings/members"]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", {
        name: "You don't have access to this page",
      }),
    ).toBeVisible();
  }
  await page.goto("/calendar");
  await expect(
    page.getByRole("heading", { name: "Calendar and Follow-Ups" }),
  ).toBeVisible();

  await signInAs(page, "seed.president", "/reports");
  await expect(
    page.getByRole("heading", { level: 1, name: "Reports and Analytics" }),
  ).toBeVisible();
  await page.goto("/settings/members");
  await expect(
    page.getByRole("heading", { level: 1, name: "Members" }),
  ).toBeVisible();
});

test("the sidebar collapses and the account menu has My Work, Profile and Sign out", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs(page, "seed.president");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav).toHaveAttribute("data-collapsed", "false");
  const wide = (await nav.boundingBox())!.width;
  await nav.getByRole("button", { name: /Collapse/ }).click();
  await expect(nav).toHaveAttribute("data-collapsed", "true");
  await expect
    .poll(async () => (await nav.boundingBox())!.width)
    .toBeLessThan(wide);

  await page.getByRole("button", { name: /Account menu/ }).click();
  await expect(page.getByRole("link", { name: "My Work" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Profile" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
});

test("phone bottom bar and no sideways scroll at 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signInAs(page, "seed.senator.ksas");
  const quick = page.getByRole("navigation", { name: "Quick" });
  await expect(quick.getByRole("link")).toHaveText([
    "Home",
    "Initiatives",
    "Calendar",
  ]);
  await expect(quick.getByRole("button", { name: "New" })).toBeVisible();
  await expect(quick.getByRole("button", { name: "More" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();

  for (const path of [
    "/",
    "/initiatives",
    "/committees",
    "/calendar",
    "/account",
  ]) {
    await page.goto(path);
    await expect(page.locator("#main")).toBeVisible();
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }

  await quick.getByRole("button", { name: "More" }).click();
  await expect(
    page.getByRole("dialog").getByRole("link", { name: "Committees" }),
  ).toBeVisible();
});

test("a sidebar click shows a loading skeleton, never a blank page", async ({
  page,
}) => {
  await signInAs(page, "seed.president");
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="page-skeleton"]'))
        document.documentElement.dataset.sawSkeleton = "yes";
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Initiatives" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Initiatives",
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-saw-skeleton",
    "yes",
  );
});
