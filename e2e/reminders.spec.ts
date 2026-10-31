import { expect as baseExpect, test } from "./helpers/test";
import {
  admin,
  createActiveMember,
  cronSecret,
  demoEmail,
  ensurePosition,
  unique,
} from "./helpers/supabase";

const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

test.beforeAll(async () => {
  await ensurePosition("E2E President", "leadership", { group: "executive" });
});

const auth = () => ({ Authorization: `Bearer ${cronSecret()}` });

test("the reminder job refuses callers without the secret", async ({
  request,
}) => {
  const none = await request.post("/api/jobs/reminders");
  expect(none.status()).toBe(401);
  const wrong = await request.post("/api/jobs/reminders", {
    headers: { Authorization: "Bearer nope" },
  });
  expect(wrong.status()).toBe(401);
  const basic = await request.post("/api/jobs/reminders", {
    headers: { Authorization: "Basic abc" },
  });
  expect(basic.status()).toBe(401);
});

test("an overdue task reminds its owner once, escalates, and shows in the owner's bell", async ({
  page,
  request,
}) => {
  const db = admin();
  const ownerEmail = demoEmail("overdue-owner");
  const owner = await createActiveMember({
    email: ownerEmail,
    fullName: "Olive Overdue",
    positionName: "E2E President",
  });
  // A fresh holder of an escalation position (the seeded Vice President), so the test can
  // see its own escalation without touching the Settings list.
  const holder = await createActiveMember({
    email: demoEmail("overdue-vp"),
    fullName: "Vera Vice",
    positionName: "Vice President (Exec VP)",
  });
  const title = `E2E ${unique("Overdue brief")}`;
  const { data: task, error } = await db
    .from("tasks")
    .insert({
      ref: "",
      title,
      owner_id: owner.memberId,
      due_date: "2020-01-15",
    })
    .select("id, ref")
    .single();
  expect(error).toBeNull();

  const run = async () => {
    const response = await request.post("/api/jobs/reminders", {
      headers: auth(),
    });
    expect(response.status()).toBe(200);
    return response.json();
  };
  const first = await run();
  expect(first.reminders).toBeGreaterThanOrEqual(1);
  expect(first.escalations).toBeGreaterThanOrEqual(1);

  const logs = async () =>
    (
      await db
        .from("reminder_log")
        .select("kind, recipient_id, period_key, overdue_since")
        .eq("subject_id", task!.id)
    ).data!;
  const afterFirst = await logs();
  expect(
    afterFirst.filter((r) => r.kind === "reminder").map((r) => r.recipient_id),
  ).toEqual([owner.memberId]);
  expect(
    afterFirst
      .filter((r) => r.kind === "escalation")
      .map((r) => r.recipient_id),
  ).toContain(holder.memberId);
  expect(afterFirst[0].period_key).toBe("2020-01-15");
  expect(afterFirst[0].overdue_since).toBe("2020-01-16");

  // A second run sends nothing new for this task.
  await run();
  expect(await logs()).toHaveLength(afterFirst.length);
  const { count } = await db
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("subject_id", task!.id)
    .eq("recipient_id", owner.memberId);
  expect(count).toBe(1);

  // The owner sees it in the bell.
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(ownerEmail)}&next=${encodeURIComponent("/my-work")}`,
  );
  const bell = page.getByRole("button", {
    name: /^Notifications, \d+ unread$/,
  });
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread");
  await bell.click();
  const center = page.getByRole("dialog", { name: "Notifications" });
  await expect(center.getByRole("listitem")).toHaveCount(1);
  await expect(center).toContainText(`${task!.ref} is overdue`);

  // Both emails (D6: always) are queued or already delivered by the job.
  const { data: mail } = await db
    .from("notifications")
    .select("event, email_status")
    .eq("subject_id", task!.id)
    .in("recipient_id", [owner.memberId, holder.memberId]);
  expect(mail!.map((m) => m.event).sort()).toEqual([
    "escalated",
    "task_overdue",
  ]);
  expect(mail!.every((m) => m.email_status !== "skipped")).toBe(true);
});
