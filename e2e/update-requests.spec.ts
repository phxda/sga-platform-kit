import { expect as baseExpect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  ensureCommittee,
  ensurePosition,
  unique,
} from "./helpers/supabase";

// Task 5.3, "Request update". Every test signs in as members created here (demo users are
// used by other specs) and works on an initiative named "E2E ..." so
// e2e/helpers/cleanup.ts removes it with its requests. The committee is "E2E ..." too.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

const visible = (page: Page) => page.locator(":visible");

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

/** An active member with a plain position, who also chairs `committeeId` when given. */
async function member(who: string, committeeId?: string) {
  const email = demoEmail(`e2e-request-${who}`);
  const fullName = `E2E ${who} ${unique("r").slice(2)}`;
  const { memberId } = await createActiveMember({
    email,
    fullName,
    positionName: "Caucus Senator",
  });
  if (committeeId) {
    // A committee position needs its committee, so it is added as a second assignment.
    const { data: position } = await admin()
      .from("positions")
      .select("id")
      .eq("name", "E2E Committee Chair")
      .single();
    const { error } = await admin().from("member_positions").insert({
      member_id: memberId,
      position_id: position!.id,
      committee_id: committeeId,
    });
    if (error) throw error;
  }
  return { email, fullName, memberId };
}

/** An initiative with `ownerId` as lead, supported by the committee (so its Chair can ask). */
async function seedInitiative(
  title: string,
  ownerId: string,
  committeeId: string,
) {
  const db = admin();
  const [status, category] = await Promise.all([
    db
      .from("initiative_statuses")
      .select("id")
      .eq("label", "In Progress")
      .single(),
    db.from("categories").select("id").eq("label", "Other").single(),
  ]);
  const { data } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title,
      description: "Created by an end-to-end test.",
      originating_member_id: ownerId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id, ref")
    .single();
  const { error } = await db.from("initiative_owners").insert([
    { initiative_id: data!.id, role: "lead", member_id: ownerId },
    { initiative_id: data!.id, role: "supporter", committee_id: committeeId },
  ]);
  if (error) throw error;
  return { id: data!.id, ref: data!.ref };
}

test("a Committee Lead asks for an update, sees it pending, and the owner's update clears it", async ({
  page,
}) => {
  const db = admin();
  const committeeId = await ensureCommittee(
    "E2E Civic Engagement",
    "e2e-civic-engagement",
  );
  await ensurePosition("E2E Committee Chair", "committee_lead", {
    group: "senate_internal",
    requiresCommittee: true,
  });
  const owner = await member("owner");
  const chair = await member("chair", committeeId);
  const initiative = await seedInitiative(
    `E2E ${unique("Voter drive")}`,
    owner.memberId,
    committeeId,
  );
  const note = `Could you share the date for the tabling plan? ${unique("n")}`;

  // The Chair (of the committee the initiative belongs to) asks.
  await signIn(page, chair.email, `/initiatives/${initiative.ref}`);
  await expect(visible(page).getByTestId("initiative-summary")).toBeVisible();
  await visible(page)
    .getByRole("button", { name: "Request update", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: `Request an update on ${initiative.ref}?`,
  });
  await dialog.getByLabel("Note (optional)").fill(note);
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(dialog).toHaveCount(0);

  // Pending for the requester: named, dated, and marked pending. The button is gone.
  const requests = page.getByRole("region", { name: "Update requests" });
  await expect(requests).toContainText(
    `Update requested by ${chair.fullName} on`,
  );
  await expect(requests).toContainText("pending");
  await expect(requests).toContainText(note);
  await expect(
    visible(page).getByRole("button", { name: "Request update", exact: true }),
  ).toHaveCount(0);

  const { data: pending } = await db
    .from("update_requests")
    .select("requested_by, resolved_at, message")
    .eq("initiative_id", initiative.id);
  expect(pending).toEqual([
    { requested_by: chair.memberId, resolved_at: null, message: note },
  ]);

  // The owner (the lead) sees the same request, then posts an update.
  await signIn(page, owner.email, `/initiatives/${initiative.ref}`);
  await expect(requests).toContainText(
    `Update requested by ${chair.fullName} on`,
  );
  const text = `Tabling plan agreed for the first week. ${unique("u")}`;
  const composer = page.getByRole("region", { name: "Post update" });
  await composer.getByLabel("What changed?").fill(text);
  await composer.getByRole("button", { name: /^Post update/ }).click();
  await expect(page.getByTestId("progress-summary")).toContainText(text);

  // The request clears on its own: no pending list is left for the owner.
  await expect(requests).toHaveCount(0);
  const { data: resolved } = await db
    .from("update_requests")
    .select("resolved_at, resolved_by_update_id")
    .eq("initiative_id", initiative.id);
  expect(resolved).toHaveLength(1);
  expect(resolved![0].resolved_at).not.toBeNull();
  expect(resolved![0].resolved_by_update_id).not.toBeNull();
});

test("a Senator who is not an owner of the initiative cannot ask for an update", async ({
  page,
}) => {
  const committeeId = await ensureCommittee(
    "E2E Civic Engagement",
    "e2e-civic-engagement",
  );
  const owner = await member("owner-senator");
  const senator = await member("senator");
  const initiative = await seedInitiative(
    `E2E ${unique("Library hours")}`,
    owner.memberId,
    committeeId,
  );

  await signIn(page, senator.email, `/initiatives/${initiative.ref}`);
  await expect(visible(page).getByTestId("initiative-summary")).toBeVisible();
  await expect(
    visible(page).getByRole("button", { name: "Request update", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Update requests" }),
  ).toHaveCount(0);
});
