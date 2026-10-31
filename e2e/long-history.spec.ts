import { expect as baseExpect, test } from "./helpers/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  unique,
} from "./helpers/supabase";

// Phase 3 review fix: a department with more than 200 communications. The history says how
// many it shows and offers "Show more", and the open commitments, open questions and
// associated initiatives still include the oldest communications. Builds its own "E2E ..."
// department, member and communications, which e2e/helpers/cleanup.ts removes.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

function must<T extends { error: unknown }>(result: T): T {
  if (result.error) throw result.error;
  return result;
}

test("a department with 230 communications shows 200, offers Show more, and keeps old open items", async ({
  page,
}) => {
  const db = admin();
  const email = demoEmail("e2e-long");
  const { memberId } = await createActiveMember({
    email,
    fullName: `E2E Long ${unique("m").slice(2)}`,
    positionName: "Caucus Senator",
  });
  const { data: dep } = await db
    .from("departments")
    .insert({ ref: "", name: unique("E2E Long Office"), kind: "office" })
    .select("id, ref")
    .single();
  const { data: contact } = await db
    .from("contacts")
    .insert({
      ref: "",
      full_name: `E2E ${unique("Long")} Person`,
      department_id: dep!.id,
    })
    .select("id")
    .single();
  const [{ data: channel }, { data: status }, { data: initiative }] =
    await Promise.all([
      db
        .from("communication_channels")
        .select("id")
        .eq("label", "Email")
        .single(),
      db
        .from("communication_statuses")
        .select("id")
        .eq("label", "Awaiting response")
        .single(),
      db.from("initiatives").select("id, ref").limit(1).single(),
    ]);
  const total = 230;
  const rows = Array.from({ length: total }, (_, i) => ({
    ref: "",
    department_id: dep!.id,
    contact_id: contact!.id,
    responsible_member_id: memberId,
    channel_id: channel!.id,
    status_id: status!.id,
    subject: `E2E Long history ${i + 1}`,
    summary: "Created by an end-to-end test.",
    // i = 0 is the newest; the last one is the oldest, well past the first 200.
    occurred_at: new Date(Date.now() - (i + 1) * 3_600_000).toISOString(),
    questions_raised: i === total - 1 ? "E2E oldest open question" : null,
  }));
  const inserted = must(
    await db.from("communications").insert(rows).select("id, subject"),
  );
  const oldest = inserted.data!.find(
    (c) => c.subject === `E2E Long history ${total}`,
  )!;
  must(
    await db.from("communication_commitments").insert({
      communication_id: oldest.id,
      party: "sga",
      description: "E2E oldest open commitment",
      status: "open",
    }),
  );
  must(
    await db.from("record_links").insert({
      a_type: "communication",
      a_id: oldest.id,
      b_type: "initiative",
      b_id: initiative!.id,
    }),
  );

  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(`/departments/${dep!.ref}`)}`,
  );
  const history = page.locator('section[aria-labelledby="history"]:visible');
  await expect(history).toContainText("Showing 200 of 230");
  await expect(history.getByRole("link", { name: "Show more" })).toBeVisible();
  await expect(history).not.toContainText(`E2E Long history ${total}`);

  // The oldest communication's open items are not lost to the history cap.
  const outstanding = page.locator(
    'section[aria-labelledby="outstanding"]:visible',
  );
  await expect(outstanding).toContainText("E2E oldest open commitment");
  await expect(outstanding).toContainText("E2E oldest open question");
  await expect(
    page
      .locator('section[aria-labelledby="initiatives"]:visible')
      .getByText(initiative!.ref, { exact: true }),
  ).toBeVisible();

  await history.getByRole("link", { name: "Show more" }).click();
  await expect(history).toContainText("230 total");
  await expect(history).toContainText(`E2E Long history ${total}`);
});
