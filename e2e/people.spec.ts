import { expect as baseExpect, test } from "./helpers/test";
import { admin } from "./helpers/supabase";

// A crawl of ~60 server-rendered pages that shares the dev server with three other workers;
// each step gets more than the default 5 s so one slow page is not a failure.
const expect = baseExpect.configure({ timeout: 20_000 });

test("every demo member and committee is reachable by link; chairs and vice chairs are marked", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const db = admin();
  const { data: members } = await db
    .from("members")
    .select("id, display_name")
    .eq("status", "active")
    .like("email", "seed.%@demo.sga.test");
  const { data: committees } = await db
    .from("committees")
    .select("id, name")
    .eq("is_archived", false);
  expect(members?.length).toBeGreaterThan(0);
  expect(committees?.length).toBeGreaterThan(0);

  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent("seed.vp@demo.sga.test")}&next=/committees`,
  );
  await expect(page.getByRole("heading", { name: "Committees" })).toBeVisible();

  let chairs = 0;
  let viceChairs = 0;
  for (const c of committees!) {
    await page
      .getByRole("list", { name: "Committee list" })
      .getByRole("link", { name: c.name, exact: true })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: c.name }),
    ).toBeVisible();
    const marks = await page
      .locator('[data-testid="committee-role"]:visible')
      .allInnerTexts();
    chairs += marks.filter((m) => m === "Chair").length;
    viceChairs += marks.filter((m) => m === "Vice Chair").length;
    // committee page -> first listed member's profile
    const first = page.locator('a[href^="/members/"]:visible').first();
    if (await first.count()) {
      const name = (await first.innerText()).trim();
      await first.click();
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    }
    await page.goto("/committees");
  }
  expect(chairs).toBeGreaterThan(0);
  expect(viceChairs).toBeGreaterThan(0);

  // Every demo member via committees index -> members index -> profile.
  for (const m of members!) {
    await page.goto("/committees");
    await page.getByRole("link", { name: "All members" }).click();
    await page.getByRole("link", { name: m.display_name, exact: true }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: m.display_name }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Positions" }),
    ).toBeVisible();
  }
});
