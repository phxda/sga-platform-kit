import { expect, test } from "@playwright/test";
import { admin } from "./helpers/supabase";

test("every demo member and committee has a page; chairs and vice chairs are marked", async ({
  page,
}) => {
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
    await page.goto(`/committees/${c.id}`);
    await expect(
      page.getByRole("heading", { level: 1, name: c.name }),
    ).toBeVisible();
    const marks = await page.getByTestId("committee-role").allInnerTexts();
    chairs += marks.filter((m) => m === "Chair").length;
    viceChairs += marks.filter((m) => m === "Vice Chair").length;
  }
  expect(chairs).toBeGreaterThan(0);
  expect(viceChairs).toBeGreaterThan(0);

  for (const m of members!) {
    await page.goto(`/members/${m.id}`);
    await expect(
      page.getByRole("heading", { level: 1, name: m.display_name }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Positions" }),
    ).toBeVisible();
  }
});
