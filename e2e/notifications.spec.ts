import { expect as baseExpect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  cronSecret,
  demoEmail,
  ensurePosition,
  signedInClient,
  unique,
} from "./helpers/supabase";

const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(90_000);

test.beforeAll(async () => {
  await ensurePosition("E2E President", "leadership", { group: "executive" });
});

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

// An actor (Leadership, so they may assign) and a recipient, both fresh so no other spec
// shares their notifications.
async function actorAndRecipient() {
  const actorEmail = demoEmail("actor");
  const recipientEmail = demoEmail("recipient");
  const actor = await createActiveMember({
    email: actorEmail,
    fullName: "Ada Actor",
    positionName: "E2E President",
  });
  const recipient = await createActiveMember({
    email: recipientEmail,
    fullName: "Rae Recipient",
    positionName: "E2E President",
  });
  const client = await signedInClient(actor.userId, actorEmail);
  return { actor, recipient, recipientEmail, client };
}

async function newInitiative(originatorId: string) {
  const db = admin();
  const [status, category] = await Promise.all([
    db.from("initiative_statuses").select("id").eq("is_default", true).single(),
    db.from("categories").select("id").eq("label", "Other").single(),
  ]);
  const { data } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title: `E2E ${unique("Notified initiative")}`,
      description: "Created by an end-to-end test.",
      originating_member_id: originatorId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id, ref")
    .single();
  return data!;
}

test("the bell counts new notifications, marks them read and opens the record", async ({
  page,
}) => {
  const { actor, recipient, recipientEmail, client } =
    await actorAndRecipient();
  const initiative = await newInitiative(actor.memberId);
  const taskTitle = `E2E ${unique("Send the agenda")}`;

  // Two events caused by the actor: an owner added, a task assigned.
  const owner = await client.from("initiative_owners").insert({
    initiative_id: initiative.id,
    role: "supporter",
    member_id: recipient.memberId,
  } as never);
  expect(owner.error).toBeNull();
  const task = await client.from("tasks").insert({
    title: taskTitle,
    owner_id: recipient.memberId,
    due_date: "2035-12-15",
  } as never);
  expect(task.error).toBeNull();
  // An edit that does not change the assignment adds nothing.
  await client
    .from("tasks")
    .update({ details: "More detail" })
    .eq("title", taskTitle);

  const db = admin();
  const { data: rows } = await db
    .from("notifications")
    .select("event, recipient_id")
    .in("recipient_id", [recipient.memberId, actor.memberId]);
  expect(rows).toHaveLength(2);
  expect(rows!.every((row) => row.recipient_id === recipient.memberId)).toBe(
    true,
  );

  await signIn(page, recipientEmail, "/my-work");
  const bell = page.getByRole("button", {
    name: /^Notifications, \d+ unread$/,
  });
  await expect(bell).toHaveAccessibleName("Notifications, 2 unread");
  await bell.click();
  const center = page.getByRole("dialog", { name: "Notifications" });
  await expect(center.getByRole("listitem")).toHaveCount(2);
  await expect(center).toContainText(`You were added to ${initiative.ref}`);
  await expect(center).toContainText("New task");

  // Mark one read.
  await center.getByRole("button", { name: /^Mark read: New task/ }).click();
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread");

  // Opening the other one goes to the initiative and marks it read.
  await center.getByRole("link", { name: new RegExp(initiative.ref) }).click();
  await expect(page).toHaveURL(new RegExp(`/initiatives/${initiative.ref}$`));
  await expect(
    page.getByRole("button", { name: /^Notifications, \d+ unread$/ }),
  ).toHaveAccessibleName("Notifications, 0 unread");

  // Nothing left to mark; the list keeps both.
  await page.getByRole("button", { name: /^Notifications,/ }).click();
  const again = page.getByRole("dialog", { name: "Notifications" });
  await expect(
    again.getByRole("button", { name: "Mark all read" }),
  ).toBeDisabled();
  await expect(again.getByRole("listitem")).toHaveCount(2);

  // The actor was told nothing about their own actions.
  const { count } = await db
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("recipient_id", actor.memberId);
  expect(count).toBe(0);
});

test("mark all read clears the count, and the center fits a 375px screen", async ({
  page,
}) => {
  const { actor, recipient, recipientEmail, client } =
    await actorAndRecipient();
  const initiative = await newInitiative(actor.memberId);
  await client.from("initiative_owners").insert({
    initiative_id: initiative.id,
    role: "lead",
    member_id: recipient.memberId,
  } as never);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, recipientEmail, "/my-work");
  await page.getByRole("button", { name: /^Notifications,/ }).click();
  const center = page.getByRole("dialog", { name: "Notifications" });
  await expect(center).toContainText(`You were added to ${initiative.ref}`);
  const box = (await center.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);

  await center.getByRole("button", { name: "Mark all read" }).click();
  await expect(
    page.getByRole("button", { name: /^Notifications,/ }),
  ).toHaveAccessibleName("Notifications, 0 unread");
});

test("email preferences decide which notifications send an email, and the job delivers each once", async ({
  page,
  request,
}) => {
  const { recipient, recipientEmail, client } = await actorAndRecipient();
  const db = admin();
  const assign = async (title: string) => {
    const { error } = await client.from("tasks").insert({
      title,
      owner_id: recipient.memberId,
      due_date: "2035-12-15",
    } as never);
    expect(error).toBeNull();
    const { data } = await db
      .from("notifications")
      .select("id, email_status, url")
      .eq("recipient_id", recipient.memberId)
      .like("title", `%${title}`)
      .single();
    return data!;
  };

  // Default: email on.
  const first = await assign(`E2E ${unique("Default on")}`);
  expect(first.email_status).toBe("pending");
  expect(first.url).toBe("/my-work");

  // Turn "Assigned a task" off on the profile page.
  await signIn(page, recipientEmail, "/account");
  const section = page.getByRole("region", { name: "Email notifications" });
  const box = section.getByRole("checkbox", {
    name: "Email me: Assigned a task",
  });
  await expect(box).toBeChecked();
  await box.click();
  await expect(section.getByRole("status")).toContainText(
    "Assigned a task: email off.",
  );
  await expect(box).not.toBeChecked();
  const second = await assign(`E2E ${unique("Pref off")}`);
  expect(second.email_status).toBe("skipped");

  // And back on.
  await box.click();
  await expect(section.getByRole("status")).toContainText(
    "Assigned a task: email on.",
  );
  const { data: pref } = await db
    .from("notification_preferences")
    .select("email_enabled")
    .eq("member_id", recipient.memberId)
    .eq("event", "task_assigned")
    .single();
  expect(pref?.email_enabled).toBe(true);
  const third = await assign(`E2E ${unique("Pref on")}`);
  expect(third.email_status).toBe("pending");

  // The job route refuses callers without the secret.
  const denied = await request.post("/api/jobs/email");
  expect(denied.status()).toBe(401);
  const wrong = await request.post("/api/jobs/email", {
    headers: { Authorization: "Bearer nope" },
  });
  expect(wrong.status()).toBe(401);

  // With the secret it delivers (the console transport in local development) and records it.
  for (const id of [first.id, third.id]) {
    await expect
      .poll(
        async () => {
          await request.post("/api/jobs/email", {
            headers: { Authorization: `Bearer ${cronSecret()}` },
          });
          const { data } = await db
            .from("notifications")
            .select("email_status")
            .eq("id", id)
            .single();
          return data?.email_status;
        },
        { timeout: 30_000 },
      )
      .toBe("sent");
  }
  const { data: rows } = await db
    .from("notifications")
    .select("id, email_status, emailed_at")
    .in("id", [first.id, second.id, third.id]);
  const byId = Object.fromEntries(rows!.map((row) => [row.id, row]));
  expect(byId[first.id].emailed_at).not.toBeNull();
  expect(byId[second.id].email_status).toBe("skipped");
});
