import { expect as baseExpect, test } from "./helpers/test";
import { enforcesTiming, PERF } from "./helpers/perf";
import type { Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  unique,
} from "./helpers/supabase";

// Task 3.9, the communications log. Every test signs in as members created here (demo users
// are taken by other specs, and concurrent sign-ins of one user clash). Contacts,
// departments and initiatives are named "E2E ..." so e2e/helpers/cleanup.ts removes them
// with their communications, commitments, follow-up tasks and links.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, position = "Caucus Senator") {
  const email = demoEmail(`e2e-comm-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const { memberId } = await createActiveMember({
    email,
    fullName,
    positionName: position,
  });
  return { email, fullName, memberId };
}

/** A contact (in a department) the tests can log communications with. */
async function contactIn(departmentName: string | null = null) {
  const db = admin();
  let departmentId: string | null = null;
  let department: { ref: string; name: string } | null = null;
  if (departmentName) {
    const { data } = await db
      .from("departments")
      .insert({
        ref: "",
        name: `E2E ${unique(departmentName)}`,
        kind: "office",
      })
      .select("id, ref, name")
      .single();
    departmentId = data!.id;
    department = data!;
  }
  const { data } = await db
    .from("contacts")
    .insert({
      ref: "",
      full_name: `E2E ${unique("Contact")}`,
      title: "Registrar",
      department_id: departmentId,
    })
    .select("id, ref, full_name")
    .single();
  return { ...data!, department, departmentId };
}

async function lookup(
  table: "communication_channels" | "communication_statuses",
  label: string,
) {
  const { data } = await admin()
    .from(table)
    .select("id")
    .eq("label", label)
    .single();
  return data!.id;
}

/** A communication inserted directly (the service role is trusted). */
async function seedCommunication(input: {
  contactId: string;
  responsibleId: string;
  subject: string;
  channel?: string;
  status?: string;
  daysAgo?: number;
  questions?: string;
}) {
  const closed = input.status === "Closed";
  const { data } = await admin()
    .from("communications")
    .insert({
      ref: "",
      contact_id: input.contactId,
      responsible_member_id: input.responsibleId,
      channel_id: await lookup(
        "communication_channels",
        input.channel ?? "Email",
      ),
      status_id: await lookup(
        "communication_statuses",
        input.status ?? "Awaiting response",
      ),
      subject: input.subject,
      summary: "Created by an end-to-end test.",
      questions_raised: input.questions ?? null,
      occurred_at: new Date(
        Date.now() - (input.daysAgo ?? 0) * 86_400_000,
      ).toISOString(),
      ...(closed
        ? { outcome: "Done", closure_notes: "Finished in the test." }
        : {}),
    })
    .select("id, ref")
    .single();
  return data!;
}

async function seedInitiative(title: string, originatorId: string) {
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
      originating_member_id: originatorId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id, ref, title")
    .single();
  await db
    .from("initiative_owners")
    .insert({ initiative_id: data!.id, role: "lead", member_id: originatorId });
  return data!;
}

const openSheet = (page: Page) =>
  page
    .getByRole("main")
    .getByRole("button", { name: "Log communication" })
    .first();

/** The five fields of the quick log, filled in; leaves the sheet open. */
async function fillQuickLog(
  page: Page,
  contactName: string,
  subject: string,
  summary: string,
) {
  const sheet = page.getByRole("dialog", { name: "Log communication" });
  await expect(sheet).toBeVisible();
  const contact = sheet.getByRole("combobox", { name: /Who did you contact/ });
  await contact.fill(contactName);
  await sheet.getByRole("option", { name: new RegExp(contactName) }).click();
  await sheet.getByLabel("Subject and purpose").fill(subject);
  await sheet.getByLabel("What happened").fill(summary);
  return sheet;
}

test(
  "logging a routine email takes under 30 seconds, and it shows up everywhere it should",
  PERF,
  async ({ page }) => {
    const me = await member("quick");
    const contact = await contactIn("Registrar Office");
    const subject = `E2E Reading room hours ${unique("s")}`;
    await signIn(page, me.email, "/communications");

    const started = Date.now();
    await openSheet(page).click();
    const sheet = page.getByRole("dialog", { name: "Log communication" });
    await expect(sheet).toBeVisible();

    // The design brief's five fields: contact (fills in the department), channel (Email),
    // subject, summary, status (Awaiting response). Date, time and who default to now and me.
    await expect(sheet.getByRole("radio", { name: "Email" })).toBeChecked();
    await expect(sheet.getByText(/Logged by you, today at/)).toBeVisible();
    await fillQuickLog(
      page,
      contact.full_name,
      subject,
      "Asked about extending the reading room hours during finals.",
    );
    await expect(
      sheet.getByText(
        `Department filled in from the contact: ${contact.department!.name}`,
      ),
    ).toBeVisible();
    await expect(sheet.getByRole("combobox", { name: /Status/ })).toContainText(
      "Awaiting response",
    );
    await sheet.getByRole("button", { name: /^Log communication/ }).click();
    await expect(page.getByText(/^Logged COM-\d+/)).toBeVisible();
    await expect(sheet).toBeHidden();
    if (enforcesTiming()) expect(Date.now() - started).toBeLessThan(30_000);

    // The log lists it, with the contact's department filled in.
    await page.goto("/communications?q=" + encodeURIComponent(subject));
    const row = page.getByRole("row", { name: new RegExp(subject) });
    await expect(row).toBeVisible();
    await expect(row).toContainText(contact.full_name);
    await expect(row).toContainText(contact.department!.name);
    await expect(row).toContainText("Awaiting response");

    // The contact's page shows it in the history, and the last interaction is today.
    await page.goto(`/contacts/${contact.ref}`);
    await expect(
      page.locator('[data-testid="communication-history"]:visible'),
    ).toContainText(subject);
    await expect(
      page.locator('[data-testid="last-interaction"]:visible'),
    ).toHaveText(/\w{3} \d{1,2}, \d{4}/);

    // ...and so does the department's.
    await page.goto(`/departments/${contact.department!.ref}`);
    await expect(
      page.locator('[data-testid="communication-history"]:visible'),
    ).toContainText(subject);
  },
);

test("details: commitments, questions and a follow-up deadline reach the contact's page and make a task for the owner", async ({
  page,
}) => {
  const me = await member("details");
  const contact = await contactIn("Dining Services");
  const subject = `E2E Dining hours ${unique("s")}`;
  // Logged from the contact's page, which pre-selects the contact.
  await signIn(page, me.email, `/contacts/${contact.ref}`);
  await openSheet(page).click();
  const sheet = page.getByRole("dialog", { name: "Log communication" });
  await expect(sheet).toBeVisible();
  await expect(
    sheet.getByRole("combobox", { name: /Who did you contact/ }),
  ).toHaveValue(contact.full_name);

  await sheet.getByLabel("Subject and purpose").fill(subject);
  await sheet
    .getByLabel("What happened")
    .fill("Talked through the dining hours.");
  await sheet.getByRole("button", { name: "Add details" }).click();
  await sheet
    .getByLabel("Questions or requests raised")
    .fill("Can the dining hall open an hour earlier?");

  await sheet.getByRole("button", { name: "Add a commitment" }).click();
  const row = sheet.getByRole("group", { name: "Commitment 1" });
  await row.getByLabel("What was promised").fill("Send the revised schedule");
  await row.getByLabel("Due date").fill("11/20/2035");
  await row.getByLabel("Due date").press("Tab");
  await sheet.getByLabel("Next action").fill("Chase the revised schedule");
  await sheet.getByLabel("Follow-up deadline").fill("11/13/2035");
  await sheet.getByLabel("Follow-up deadline").press("Tab");
  await sheet.getByRole("button", { name: /^Log communication/ }).click();
  await expect(page.getByText(/^Logged COM-\d+/)).toBeVisible();
  await expect(sheet).toBeHidden();

  // The follow-up deadline made a task for the responsible member, linked to it.
  const db = admin();
  const { data: comm } = await db
    .from("communications")
    .select("id, ref, responsible_member_id")
    .eq("subject", subject)
    .single();
  expect(comm!.responsible_member_id).toBe(me.memberId);
  const { data: tasks } = await db
    .from("tasks")
    .select("title, owner_id, due_date, status")
    .eq("communication_id", comm!.id);
  expect(tasks).toEqual([
    {
      title: "Chase the revised schedule",
      owner_id: me.memberId,
      due_date: "2035-11-13",
      status: "open",
    },
  ]);

  // The contact's page shows the outstanding commitment and the open question.
  await page.goto(`/contacts/${contact.ref}`);
  const outstanding = page.getByRole("region", {
    name: "Outstanding requests and commitments",
  });
  await expect(outstanding).toContainText("Send the revised schedule");
  await expect(outstanding).toContainText("They committed");
  await expect(outstanding).toContainText(
    "Can the dining hall open an hour earlier?",
  );

  // The communication page lists the same commitment and the follow-up.
  await page.goto(`/communications/${comm!.ref}`);
  await expect(
    page.locator('[data-testid="commitment"]:visible'),
  ).toContainText("Send the revised schedule");
  await expect(
    page.locator('[data-testid="next-action"]:visible'),
  ).toContainText("Chase the revised schedule");

  // Marking the commitment fulfilled takes it off the contact's page.
  await page
    .getByRole("button", { name: "Mark fulfilled: Send the revised schedule" })
    .click();
  await expect(
    page.locator('[data-testid="commitment"]:visible'),
  ).toContainText("Fulfilled");
  await page.goto(`/contacts/${contact.ref}`);
  await expect(
    page.getByRole("region", { name: "Outstanding requests and commitments" }),
  ).not.toContainText("Send the revised schedule");
});

test("a response can be recorded and moves the status to Responded", async ({
  page,
}) => {
  const me = await member("response");
  const contact = await contactIn();
  const comm = await seedCommunication({
    contactId: contact.id,
    responsibleId: me.memberId,
    subject: `E2E Awaiting a reply ${unique("s")}`,
  });
  await signIn(page, me.email, `/communications/${comm.ref}`);
  await expect(
    page.getByRole("main").getByText("Awaiting response").first(),
  ).toBeVisible();

  await page.getByRole("button", { name: "Record a response" }).click();
  const form = page.getByRole("form", { name: "Record a response" });
  await form
    .getByLabel("What was said")
    .fill("They agreed to extend the hours.");
  await form.getByRole("button", { name: "Save response" }).click();
  await expect(form).toHaveCount(0);

  const responses = page.locator('[data-testid="responses"]:visible');
  await expect(responses).toContainText("They agreed to extend the hours.");
  await expect(responses).toContainText(contact.full_name);
  await expect(
    page.locator('[data-testid="communication-properties"]:visible'),
  ).toContainText("Responded");
});

test("closing needs an outcome and closure notes", async ({ page }) => {
  const me = await member("close");
  const contact = await contactIn();
  const comm = await seedCommunication({
    contactId: contact.id,
    responsibleId: me.memberId,
    subject: `E2E To be closed ${unique("s")}`,
  });
  await signIn(page, me.email, `/communications/${comm.ref}`);

  await page.getByRole("button", { name: /^Edit status:/ }).click();
  const form = page.getByRole("form", { name: "Edit status" });
  await form.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: "Closed" }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("alert")).toContainText(
    "Say what the outcome was to close it",
  );

  await form.getByLabel("Outcome").fill("Hours extended");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("alert")).toContainText("Add closure notes");

  await form.getByLabel("Closure notes").fill("Confirmed by the registrar.");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toHaveCount(0);

  const closure = page.locator('[data-testid="communication-closure"]:visible');
  await expect(closure).toContainText("Hours extended");
  await expect(closure).toContainText("Confirmed by the registrar.");
  const { data } = await admin()
    .from("communications")
    .select("outcome, closure_notes, closed_at")
    .eq("id", comm.id)
    .single();
  expect(data!.outcome).toBe("Hours extended");
  expect(data!.closed_at).not.toBeNull();

  // Logging straight into Closed asks for the same two things.
  await page.goto("/communications");
  await openSheet(page).click();
  const sheet = page.getByRole("dialog", { name: "Log communication" });
  await fillQuickLog(
    page,
    contact.full_name,
    `E2E Closed at once ${unique("s")}`,
    "Done.",
  );
  await sheet.getByRole("combobox", { name: /Status/ }).click();
  await page.getByRole("option", { name: "Closed" }).click();
  await sheet.getByRole("button", { name: /^Log communication/ }).click();
  await expect(sheet.getByRole("alert")).toHaveText("2 fields need attention.");
  await expect(sheet.getByLabel("Outcome")).toBeFocused();
  await sheet.getByLabel("Outcome").fill("Answered");
  await sheet.getByLabel("Closure notes").fill("They replied in full.");
  await sheet.getByRole("button", { name: /^Log communication/ }).click();
  await expect(page.getByText(/^Logged COM-\d+/)).toBeVisible();
});

test("the list narrows with the shared filters and its own status, channel and search", async ({
  page,
}) => {
  const me = await member("filters");
  const one = await contactIn("Filter Office A");
  const two = await contactIn("Filter Office B");
  const tag = unique("f");
  const a = await seedCommunication({
    contactId: one.id,
    responsibleId: me.memberId,
    subject: `E2E Alpha ${tag}`,
    channel: "Email",
    status: "Awaiting response",
  });
  const b = await seedCommunication({
    contactId: two.id,
    responsibleId: me.memberId,
    subject: `E2E Beta ${tag}`,
    channel: "Meeting",
    status: "Responded",
  });
  const old = await seedCommunication({
    contactId: one.id,
    responsibleId: me.memberId,
    subject: `E2E Gamma ${tag}`,
    daysAgo: 400,
  });
  await signIn(page, me.email, `/communications?q=${tag}`);
  const table = page.getByRole("table", { name: "Communications" });
  await expect(
    table.getByRole("row", { name: new RegExp(a.ref) }),
  ).toBeVisible();
  await expect(
    table.getByRole("row", { name: new RegExp(b.ref) }),
  ).toBeVisible();
  // Outside the default period: left out until the period reaches it.
  await expect(
    table.getByRole("row", { name: new RegExp(old.ref) }),
  ).toHaveCount(0);
  await expect(
    page.locator('[data-testid="result-count"]:visible'),
  ).toContainText("2 communications");

  // The shared contact filter (stakeholder).
  await page.goto(`/communications?q=${tag}&contact=${two.id}`);
  await expect(
    table.getByRole("row", { name: new RegExp(b.ref) }),
  ).toBeVisible();
  await expect(table.getByRole("row", { name: new RegExp(a.ref) })).toHaveCount(
    0,
  );

  // The shared member filter (responsible) and department filter.
  await page.goto(
    `/communications?q=${tag}&member=${me.memberId}&department=${one.departmentId}`,
  );
  await expect(
    table.getByRole("row", { name: new RegExp(a.ref) }),
  ).toBeVisible();
  await expect(table.getByRole("row", { name: new RegExp(b.ref) })).toHaveCount(
    0,
  );

  // The list's own status and channel.
  const status = await lookup("communication_statuses", "Responded");
  await page.goto(`/communications?q=${tag}&commStatus=${status}`);
  await expect(
    table.getByRole("row", { name: new RegExp(b.ref) }),
  ).toBeVisible();
  await expect(table.getByRole("row", { name: new RegExp(a.ref) })).toHaveCount(
    0,
  );
  const meeting = await lookup("communication_channels", "Email");
  await page.goto(`/communications?q=${tag}&channel=${meeting}`);
  await expect(
    table.getByRole("row", { name: new RegExp(a.ref) }),
  ).toBeVisible();
  await expect(table.getByRole("row", { name: new RegExp(b.ref) })).toHaveCount(
    0,
  );

  // A wider period brings the old one in; the filter bar says status and outcome are not
  // for communications.
  await page.goto(`/communications?q=${tag}&from=2000-01-01`);
  await expect(
    table.getByRole("row", { name: new RegExp(old.ref) }),
  ).toBeVisible();
  await page
    .getByRole("search", { name: "Filters" })
    .getByRole("button", { name: "Status", exact: true })
    .click();
  await expect(
    page.getByText("Status and outcome apply to initiatives only."),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  // The filter controls write the URL: choose a channel in the bar.
  await page
    .getByRole("search", { name: "Filters" })
    .getByRole("button", { name: "Channel" })
    .click();
  await page.getByRole("checkbox", { name: "Meeting" }).click();
  await expect(page).toHaveURL(/channel=/);
  await expect(
    table.getByRole("row", { name: new RegExp(b.ref) }),
  ).toBeVisible();
  await expect(table.getByRole("row", { name: new RegExp(a.ref) })).toHaveCount(
    0,
  );
});

test("logging from an initiative pre-links it, and the links work from both pages", async ({
  page,
}) => {
  const me = await member("initlink");
  const contact = await contactIn();
  const initiative = await seedInitiative(
    `E2E Extend library hours ${unique("i")}`,
    me.memberId,
  );
  const subject = `E2E Library hours ${unique("s")}`;
  await signIn(page, me.email, `/initiatives/${initiative.ref}`);
  await openSheet(page).click();
  const sheet = page.getByRole("dialog", { name: "Log communication" });
  await expect(sheet.getByText(initiative.title)).toBeVisible();
  await fillQuickLog(
    page,
    contact.full_name,
    subject,
    "Raised the library hours.",
  );
  await sheet.getByRole("button", { name: /^Log communication/ }).click();
  await expect(page.getByText(/^Logged COM-\d+/)).toBeVisible();

  // The initiative page lists it under its linked communications and in its activity,
  // and the link opens the communication.
  const links = page.locator('[data-testid="linked-records"]:visible');
  await expect(links).toContainText(subject);
  const { data: comm } = await admin()
    .from("communications")
    .select("ref")
    .eq("subject", subject)
    .single();
  await links.getByRole("link", { name: comm!.ref }).click();
  await expect(page).toHaveURL(new RegExp(`/communications/${comm!.ref}`));

  // The communication page shows the initiative, linked from its side too.
  const back = page.locator('[data-testid="linked-records"]:visible');
  await expect(back).toContainText(initiative.ref);
  await expect(back).toContainText(initiative.title);

  // Removing the link from the communication removes it from the initiative.
  await back
    .getByRole("button", { name: `Remove link to ${initiative.title}` })
    .click();
  await expect(back).toHaveCount(0);
  await page.goto(`/initiatives/${initiative.ref}`);
  await expect(
    page.locator('[data-testid="linked-records"]:visible'),
  ).toHaveCount(0);
});

test("fields edit in place, members join, and a Viewer can read but not change", async ({
  page,
  browser,
}) => {
  const me = await member("edit");
  const other = await member("involved");
  const contact = await contactIn("Edit Office");
  const original = `E2E Original subject ${unique("s")}`;
  const comm = await seedCommunication({
    contactId: contact.id,
    responsibleId: me.memberId,
    subject: original,
  });
  await signIn(page, me.email, `/communications/${comm.ref}`);

  await page.getByRole("button", { name: /^Edit subject:/ }).click();
  const subjectForm = page.getByRole("form", { name: "Edit subject" });
  const newSubject = `E2E Renamed ${unique("s")}`;
  await subjectForm.getByLabel("Subject and purpose").fill(newSubject);
  await subjectForm.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: newSubject }),
  ).toBeVisible();

  // Undo puts the old subject back.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: original }),
  ).toBeVisible();

  // A member joins the communication.
  const involved = page.locator(
    '[data-testid="communication-properties"]:visible',
  );
  await involved
    .getByRole("combobox", { name: "Add a member" })
    .fill(other.fullName);
  await page.getByRole("option", { name: new RegExp(other.fullName) }).click();
  await expect(
    involved.getByRole("list", { name: "Members involved" }),
  ).toContainText(other.fullName);

  // A Viewer reads everything and is offered nothing to change.
  const viewer = await member("viewer", "SGA Advisor");
  const context = await browser.newContext();
  const viewerPage = await context.newPage();
  await signIn(viewerPage, viewer.email, `/communications/${comm.ref}`);
  await expect(viewerPage.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(viewerPage.getByRole("button", { name: /^Edit / })).toHaveCount(
    0,
  );
  await expect(
    viewerPage.getByRole("button", { name: "Record a response" }),
  ).toHaveCount(0);
  await viewerPage.goto("/communications");
  await expect(
    viewerPage
      .getByRole("main")
      .getByRole("button", { name: "Log communication" }),
  ).toHaveCount(0);
  await context.close();
});

test("the log, a communication and the quick log fit a 375px phone without sideways scroll", async ({
  page,
}) => {
  const me = await member("phone");
  const contact = await contactIn("Phone Office");
  const comm = await seedCommunication({
    contactId: contact.id,
    responsibleId: me.memberId,
    subject: `E2E A rather long subject that has to wrap on a small phone screen ${unique("s")}`,
    questions:
      "A question that is also fairly long and must wrap without pushing the page wider.",
  });
  await page.setViewportSize({ width: 375, height: 812 });
  const overflow = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );

  await signIn(page, me.email, `/communications?q=${comm.ref}`);
  await expect(
    page.getByRole("row", { name: new RegExp(comm.ref) }),
  ).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);

  await page.goto(`/communications/${comm.ref}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);

  await page.goto("/communications");
  await openSheet(page).click();
  const sheet = page.getByRole("dialog", { name: "Log communication" });
  await expect(sheet.getByLabel("Subject and purpose")).toBeVisible();
  await sheet.getByRole("button", { name: "Add details" }).click();
  await sheet.getByRole("button", { name: "Add a commitment" }).click();
  expect(await overflow()).toBeLessThanOrEqual(0);
  const box = await sheet.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(375);
  // The sheet's own contents do not scroll sideways either.
  expect(
    await sheet.evaluate((el) => {
      const body = el.querySelector("form")!.parentElement!;
      return body.scrollWidth - body.clientWidth;
    }),
  ).toBeLessThanOrEqual(0);
});
