import { expect as baseExpect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  ensurePosition,
  signedInClient,
  unique,
} from "./helpers/supabase";

// Task 6.3, My Work. Every test signs in as members created here (never the demo seed's) and
// works on records named "E2E ..." so e2e/helpers/cleanup.ts removes them, notebook entries
// included (they go with their owners).
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

test.beforeAll(async () => {
  await ensurePosition("E2E President", "leadership", { group: "executive" });
});

async function signIn(page: Page, email: string, next = "/my-work") {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, positionName = "Caucus Senator") {
  const email = demoEmail(`e2e-mywork-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const created = await createActiveMember({ email, fullName, positionName });
  return { email, fullName, ...created };
}

async function initiative(
  title: string,
  leadId: string,
  lastUpdateAt = new Date().toISOString(),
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
      originating_member_id: leadId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: lastUpdateAt,
    })
    .select("id, ref")
    .single();
  const { error } = await db
    .from("initiative_owners")
    .insert({ initiative_id: data!.id, role: "lead", member_id: leadId });
  if (error) throw error;
  return { id: data!.id, ref: data!.ref };
}

async function task(
  title: string,
  ownerId: string,
  dueDate: string,
  initiativeId?: string,
) {
  const { data, error } = await admin()
    .from("tasks")
    .insert({
      ref: "",
      title,
      owner_id: ownerId,
      due_date: dueDate,
      initiative_id: initiativeId ?? null,
    })
    .select("id, ref")
    .single();
  if (error) throw error;
  return data;
}

test("a Senator resolves every overdue item from My Work", async ({ page }) => {
  const db = admin();
  const senator = await member("senator");
  const requester = await member("requester", "E2E President");

  const overdueUpdate = await initiative(
    `E2E ${unique("Quiet initiative")}`,
    senator.memberId,
    "2020-01-01T12:00:00Z",
  );
  const doneByCheck = `E2E ${unique("Send the agenda")}`;
  const linkedFollowUp = `E2E ${unique("Chase the registrar")}`;
  const moved = `E2E ${unique("Book the room")}`;
  const taskA = await task(doneByCheck, senator.memberId, "2020-01-02");
  const taskB = await task(
    linkedFollowUp,
    senator.memberId,
    "2020-01-03",
    overdueUpdate.id,
  );
  const taskC = await task(moved, senator.memberId, "2020-01-04");
  const note = `Could you share where this stands? ${unique("n")}`;
  const { error: requestError } = await db.from("update_requests").insert({
    initiative_id: overdueUpdate.id,
    requested_by: requester.memberId,
    message: note,
  });
  if (requestError) throw requestError;

  await signIn(page, senator.email);
  await expect(page.getByRole("heading", { name: "My Work" })).toBeVisible();
  const summary = page.getByTestId("my-work-summary");
  await expect(summary).toHaveText(
    "Needs you: 3 overdue follow-ups, 1 overdue update, 1 update request.",
  );

  const overdue = page.getByRole("region", { name: "Overdue follow-ups" });
  await expect(overdue).toContainText(doneByCheck);
  await expect(overdue).toContainText(linkedFollowUp);
  await expect(overdue).toContainText(moved);
  const assigned = page.getByRole("region", { name: "Assigned initiatives" });
  await expect(assigned).toContainText(overdueUpdate.ref);
  await expect(assigned).toContainText("Update overdue");
  await expect(
    page.getByRole("region", { name: "Update requests" }),
  ).toContainText(note);

  // Mark a task done, and a follow-up on an initiative done.
  await overdue
    .getByRole("button", { name: `Mark done: ${doneByCheck}` })
    .click();
  await expect(overdue).not.toContainText(doneByCheck);
  await overdue
    .getByRole("button", { name: `Mark done: ${linkedFollowUp}` })
    .click();
  await expect(overdue).not.toContainText(linkedFollowUp);

  // Move a due date in place: it leaves Overdue and joins Next actions.
  await overdue
    .getByRole("button", { name: new RegExp(`Edit due date of ${moved}`) })
    .click();
  const edit = overdue.getByRole("form", { name: `Edit due date of ${moved}` });
  await edit.getByLabel("Due date").fill("12/15/2035");
  await edit.getByLabel("Due date").blur();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(overdue).not.toContainText(moved);
  await expect(
    page.getByRole("region", { name: "Next actions" }),
  ).toContainText(moved);
  await expect(summary).toHaveText(
    "Needs you: 1 overdue update, 1 update request.",
  );

  // Post the update from the page: the overdue flag and the request both clear.
  await assigned
    .getByRole("button", { name: `Post update on ${overdueUpdate.ref}` })
    .click();
  const dialog = page.getByRole("dialog", { name: "Post update" });
  const text = `Registrar agreed to the room booking. ${unique("u")}`;
  await dialog.getByLabel("What changed?").fill(text);
  await dialog.getByRole("button", { name: "Post update" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(summary).toHaveText("Nothing overdue.");
  await expect(assigned).not.toContainText("Update overdue");
  await expect(
    page.getByRole("region", { name: "Update requests" }),
  ).toHaveCount(0);

  const { data: tasks } = await db
    .from("tasks")
    .select("id, status, due_date")
    .in("id", [taskA.id, taskB.id, taskC.id]);
  const byId = Object.fromEntries((tasks ?? []).map((t) => [t.id, t]));
  expect(byId[taskA.id]!.status).toBe("done");
  expect(byId[taskB.id]!.status).toBe("done");
  expect(byId[taskC.id]).toMatchObject({
    status: "open",
    due_date: "2035-12-15",
  });
  const { data: request } = await db
    .from("update_requests")
    .select("resolved_at")
    .eq("initiative_id", overdueUpdate.id)
    .single();
  expect(request!.resolved_at).not.toBeNull();
});

test("the quick-log bar logs a follow-up without leaving the page", async ({
  page,
}) => {
  const senator = await member("logger");
  await signIn(page, senator.email);
  const bar = page.getByRole("region", { name: "Quick log" });
  await expect(
    bar.getByRole("button", { name: "Log communication" }),
  ).toBeVisible();
  await bar.getByRole("button", { name: "Add follow-up" }).click();
  const dialog = page.getByRole("dialog", { name: "Add follow-up" });
  const title = `E2E ${unique("Call the dean")}`;
  await dialog.getByLabel("Next action").fill(title);
  await dialog.getByRole("button", { name: "Add follow-up" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/my-work$/);
  await expect(
    page.getByRole("region", { name: "Next actions" }),
  ).toContainText(title);
});

test("notebook notes autosave, persist, and Personal and Shared stay apart", async ({
  page,
}) => {
  const db = admin();
  const senator = await member("writer");
  await signIn(page, senator.email);
  const notebook = page.getByRole("region", { name: "Notebook" });

  // Personal tab: type a note and watch the indicator settle on Saved.
  await notebook.getByRole("button", { name: "New personal note" }).click();
  const personal = notebook.getByRole("group", { name: "Personal note" });
  const title = `E2E ${unique("Plan")}`;
  await personal
    .getByRole("textbox", { name: "Title", exact: true })
    .fill(title);
  await personal
    .getByRole("textbox", { name: "Note", exact: true })
    .fill("First thoughts about the budget.");
  await expect(personal.getByTestId("note-save-state")).toHaveText("Saved");
  const { data: first } = await db
    .from("notebook_entries")
    .select("id, visibility, title, body")
    .eq("owner_id", senator.memberId);
  expect(first).toEqual([
    {
      id: expect.any(String),
      visibility: "personal",
      title,
      body: "First thoughts about the budget.",
    },
  ]);

  // Editing the same note updates it; it does not make a second one.
  const named = personal;
  await named
    .getByRole("textbox", { name: "Note", exact: true })
    .fill("First thoughts, then a second pass.");
  await expect(named.getByTestId("note-save-state")).toHaveText("Saved");
  const { data: second } = await db
    .from("notebook_entries")
    .select("id, body")
    .eq("owner_id", senator.memberId);
  expect(second).toHaveLength(1);
  expect(second![0]!.id).toBe(first![0]!.id);
  expect(second![0]!.body).toBe("First thoughts, then a second pass.");

  // Shared tab: a note there is saved as shared.
  await notebook.getByRole("tab", { name: "Shared" }).click();
  await notebook.getByRole("button", { name: "New shared note" }).click();
  const shared = notebook.getByRole("group", { name: "Shared note" });
  await shared
    .getByRole("textbox", { name: "Note", exact: true })
    .fill("Agenda items for the exec meeting.");
  await expect(shared.getByTestId("note-save-state")).toHaveText("Saved");
  const { data: sharedRows } = await db
    .from("notebook_entries")
    .select("visibility")
    .eq("owner_id", senator.memberId)
    .eq("body", "Agenda items for the exec meeting.");
  expect(sharedRows).toEqual([{ visibility: "shared" }]);

  // A reload brings both back, each on its own tab.
  await page.goto("/my-work");
  await expect(
    notebook.getByRole("group", { name: "Personal note" }),
  ).toBeVisible();
  await notebook.getByRole("tab", { name: "Shared" }).click();
  await expect(
    notebook.getByRole("textbox", { name: "Note", exact: true }),
  ).toHaveValue("Agenda items for the exec meeting.");

  // Delete asks first, then removes the note.
  await notebook.getByRole("button", { name: "Delete", exact: true }).click();
  await notebook.getByRole("button", { name: "Delete note" }).click();
  await expect(
    notebook.getByRole("textbox", { name: "Note", exact: true }),
  ).toHaveCount(0);
  await expect
    .poll(async () => {
      const { data } = await db
        .from("notebook_entries")
        .select("id")
        .eq("owner_id", senator.memberId)
        .eq("visibility", "shared");
      return data?.length;
    })
    .toBe(0);
});

test("Leadership cannot read a Personal notebook entry through the page, search or the API, but reads Shared ones", async ({
  page,
}) => {
  const db = admin();
  const senator = await member("author");
  const leader = await member("leader", "E2E President");
  const personalTitle = `E2E ${unique("PrivateTitle")}`;
  const personalBody = `Quietly weighing options ${unique("pb")}`;
  const sharedTitle = `E2E ${unique("SharedTitle")}`;
  const sharedBody = `Agenda for the exec ${unique("sb")}`;
  const { error } = await db.from("notebook_entries").insert([
    {
      owner_id: senator.memberId,
      visibility: "personal",
      title: personalTitle,
      body: personalBody,
    },
    {
      owner_id: senator.memberId,
      visibility: "shared",
      title: sharedTitle,
      body: sharedBody,
    },
  ]);
  if (error) throw error;

  // The author sees both on their own page (control).
  await signIn(page, senator.email);
  const own = page.getByRole("region", { name: "Notebook" });
  await expect(
    own.getByRole("textbox", { name: "Title", exact: true }),
  ).toHaveValue(personalTitle);
  await page.context().clearCookies();

  // Leadership: the page shows the shared note, never the personal one.
  await signIn(page, leader.email);
  const notebook = page.getByRole("region", { name: "Notebook" });
  await notebook.getByRole("tab", { name: "Shared" }).click();
  const others = notebook.getByRole("region", {
    name: "Shared by other members",
  });
  await expect(others).toContainText(sharedTitle);
  await expect(others).toContainText(sharedBody);
  await expect(others).toContainText(senator.fullName);
  await expect(notebook).not.toContainText(personalTitle);
  await notebook.getByRole("tab", { name: "Personal" }).click();
  await expect(notebook).not.toContainText(personalTitle);

  // Nothing the server sends for the page, or through the API, carries it.
  const html = await (await page.request.get("/my-work")).text();
  expect(html).not.toContain(personalTitle);
  expect(html).not.toContain(personalBody);
  expect(html).toContain(sharedTitle);
  for (const query of [personalTitle, personalBody.slice(0, 20), "Quietly"]) {
    const response = await page.request.get(
      `/api/search?q=${encodeURIComponent(query)}&limit=25`,
    );
    expect(response.ok()).toBe(true);
    const body = await response.text();
    expect(body).not.toContain(personalTitle);
    expect(body).not.toContain(personalBody);
  }
  // Shared notes are read in the notebook, not found by search either.
  const searched = await page.request.get(
    `/api/search?q=${encodeURIComponent(sharedTitle)}`,
  );
  expect(await searched.text()).not.toContain(sharedBody);

  // And the database itself, as Leadership, refuses the row.
  const client = await signedInClient(leader.userId, leader.email);
  const { data: visible } = await client
    .from("notebook_entries")
    .select("title, visibility")
    .eq("owner_id", senator.memberId);
  expect(visible).toEqual([{ title: sharedTitle, visibility: "shared" }]);
});

test("a Senator sees their own report, and a phone has no sideways scroll", async ({
  page,
}) => {
  const senator = await member("reporter");
  const ini = await initiative(
    `E2E ${unique("Report initiative")}`,
    senator.memberId,
  );
  await task(
    `E2E ${unique("Report task")}`,
    senator.memberId,
    "2035-01-01",
    ini.id,
  );
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, senator.email);
  const report = page.getByRole("region", { name: "Senator report" });
  await expect(report).toBeVisible();
  const table = report.getByTestId("report-table");
  await expect(
    table.getByRole("row", { name: /Open initiatives led\s+\(now\)\s+1/ }),
  ).toBeVisible();
  await expect(
    table.getByRole("row", { name: /Outstanding tasks\s+\(now\)\s+1/ }),
  ).toBeVisible();
  // The chart has a text alternative naming every bar.
  await expect(report.getByTestId("report-chart")).toHaveAttribute(
    "aria-label",
    /Progress updates submitted \d+, Communications logged \d+/,
  );
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(fits).toBe(true);

  // Open the sheet and the notebook editors at phone width too.
  await page
    .getByRole("region", { name: "Notebook" })
    .getByRole("button", { name: "New personal note" })
    .click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
