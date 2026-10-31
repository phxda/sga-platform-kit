import { expect as baseExpect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  unique,
} from "./helpers/supabase";
import { addDaysIso, formatDateWeekday, todayIso } from "../src/lib/dates";

// Task 5.4: the calendar views and the private ICS link. Every test signs in as members
// created here; tasks, contacts and communications are named "E2E ..." so
// e2e/helpers/cleanup.ts removes them, and the members' calendar links with them.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, position = "Caucus Senator") {
  const email = demoEmail(`e2e-cal-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const { memberId } = await createActiveMember({
    email,
    fullName,
    positionName: position,
  });
  return { email, fullName, memberId };
}

async function addTask(ownerId: string, title: string, dueDate: string) {
  const { error } = await admin()
    .from("tasks")
    .insert({ ref: "", title, owner_id: ownerId, due_date: dueDate });
  if (error) throw error;
}

/** Creates (or resets) the signed-in member's link on /calendar and returns its URL. */
async function newLink(page: Page, button: "Create link" | "Reset link") {
  const field = page.getByLabel("Your private link");
  const before = (await field.count()) ? await field.inputValue() : "";
  await page.getByRole("button", { name: button }).click();
  await expect(field).toBeVisible();
  await expect(field).not.toHaveValue(before);
  return field.inputValue();
}

/** The events of an ICS body: unfolded lines grouped per VEVENT. */
function parseEvents(body: string) {
  const lines = body.replace(/\r\n[ \t]/g, "").split("\r\n");
  const events: Record<string, string>[] = [];
  let current: Record<string, string> | null = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") current = {};
    else if (line === "END:VEVENT" && current) {
      events.push(current);
      current = null;
    } else if (current) {
      const i = line.indexOf(":");
      current[line.slice(0, i)] = line.slice(i + 1);
    }
  }
  return events;
}

test("a follow-up from the communication form is on the calendar (month and agenda) and in the ICS feed", async ({
  page,
  request,
}) => {
  const me = await member("followup");
  const { data: contact } = await admin()
    .from("contacts")
    .insert({ ref: "", full_name: `E2E ${unique("Contact")}` })
    .select("ref")
    .single();
  const today = todayIso();
  const [y, m, d] = today.split("-");
  const subject = `E2E Dining hours ${unique("s")}`;
  const followUp = `E2E Chase the schedule ${unique("f")}`;

  await signIn(page, me.email, `/contacts/${contact!.ref}`);
  await page
    .getByRole("main")
    .getByRole("button", { name: "Log communication" })
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: "Log communication" });
  await sheet.getByLabel("Subject and purpose").fill(subject);
  await sheet.getByLabel("What happened").fill("Talked through the hours.");
  await sheet.getByRole("button", { name: "Add details" }).click();
  await sheet.getByLabel("Next action").fill(followUp);
  await sheet.getByLabel("Follow-up deadline").fill(`${m}/${d}/${y}`);
  await sheet.getByLabel("Follow-up deadline").press("Tab");
  await sheet.getByRole("button", { name: /^Log communication/ }).click();
  await expect(page.getByText(/^Logged COM-\d+/)).toBeVisible();

  // Month view: the day's items are listed under the grid.
  await page.goto("/calendar");
  const day = page.getByRole("region", { name: formatDateWeekday(today) });
  await expect(day.getByRole("link", { name: followUp })).toBeVisible();
  await expect(day).toContainText("Open");

  // Agenda view.
  await page.getByRole("tab", { name: "Agenda" }).click();
  await expect(page.getByRole("link", { name: followUp })).toBeVisible();

  // The ICS feed, fetched with no session, carries the same follow-up as an all-day event.
  const url = await newLink(page, "Create link");
  expect(url).toMatch(/\/api\/calendar\/[0-9a-f]{64}$/);
  const response = await request.get(url);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/calendar");
  const events = parseEvents(await response.text());
  const event = events.find((e) => e.SUMMARY === `Due: ${followUp}`);
  expect(event).toBeTruthy();
  expect(event!["DTSTART;VALUE=DATE"]).toBe(`${y}${m}${d}`);
  expect(event!["DTEND;VALUE=DATE"]).toBe(
    addDaysIso(today, 1).replaceAll("-", ""),
  );
  expect(event!.UID).toMatch(/@sga-platform$/);
});

test("resetting the link makes the old one stop working", async ({
  page,
  request,
}) => {
  const me = await member("reset");
  await signIn(page, me.email, "/calendar");
  const first = await newLink(page, "Create link");
  expect((await request.get(first)).status()).toBe(200);

  const second = await newLink(page, "Reset link");
  expect(second).not.toBe(first);
  expect((await request.get(first)).status()).toBe(404);
  expect((await request.get(second)).status()).toBe(200);
  expect(
    (
      await request.get(`${new URL(first).origin}/api/calendar/not-a-token`)
    ).status(),
  ).toBe(404);
});

test("Leadership can view another member's calendar and pick one; a Senator cannot", async ({
  page,
}) => {
  const leader = await member("leader", "President");
  const senator = await member("senator");
  const today = todayIso();
  const senatorTask = `E2E Senator task ${unique("t")}`;
  const leaderTask = `E2E Leader task ${unique("t")}`;
  await addTask(senator.memberId, senatorTask, today);
  await addTask(leader.memberId, leaderTask, today);

  // Leadership starts on their own calendar, then picks the Senator.
  await signIn(page, leader.email, "/calendar");
  await page.getByRole("tab", { name: "Agenda" }).click();
  await expect(page.getByText(leaderTask)).toBeVisible();
  await expect(page.getByText(senatorTask)).toHaveCount(0);
  await page.getByRole("combobox", { name: "Whose calendar" }).click();
  await page.getByRole("option", { name: senator.fullName }).click();
  await expect(page).toHaveURL(new RegExp(`member=${senator.memberId}`));
  await page.getByRole("tab", { name: "Agenda" }).click();
  await expect(page.getByText(senatorTask)).toBeVisible();
  await expect(page.getByText(leaderTask)).toHaveCount(0);

  // A Senator has no picker, and asking for someone else's calendar shows their own.
  await signIn(page, senator.email, `/calendar?member=${leader.memberId}`);
  await expect(
    page.getByRole("heading", { name: "Calendar and Follow-Ups" }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Whose calendar" }),
  ).toHaveCount(0);
  await page.getByRole("tab", { name: "Agenda" }).click();
  await expect(page.getByText(senatorTask)).toBeVisible();
  await expect(page.getByText(leaderTask)).toHaveCount(0);
});

test("arrow keys move between days in the month grid", async ({ page }) => {
  const me = await member("keys");
  await signIn(page, me.email, "/calendar");
  const grid = page.getByRole("grid", { name: /^Month of/ });
  const today = todayIso();
  const todayButton = grid.locator(`button[data-day="${today}"]`);
  await todayButton.focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    grid.locator(`button[data-day="${addDaysIso(today, 1)}"]`),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(
    grid.locator(`button[data-day="${addDaysIso(today, 8)}"]`),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("region", { name: formatDateWeekday(addDaysIso(today, 8)) }),
  ).toBeVisible();
});

test("on a phone the calendar opens on the agenda and nothing scrolls sideways", async ({
  page,
}) => {
  const me = await member("phone");
  const today = todayIso();
  for (let i = 0; i < 4; i++) {
    await addTask(
      me.memberId,
      `E2E A rather long next action title number ${i} that goes on and on ${unique("p")}`,
      addDaysIso(today, i),
    );
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, me.email, "/calendar");
  await expect(page.getByRole("tab", { name: "Agenda" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const noSidewaysScroll = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
  expect(await noSidewaysScroll()).toBe(true);
  for (const view of ["Month", "Week", "Lists"]) {
    await page.getByRole("tab", { name: view }).click();
    await expect(page.getByRole("tab", { name: view })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await noSidewaysScroll()).toBe(true);
  }
});
