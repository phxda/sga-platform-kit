import { expect, test } from "./helpers/test";
import type { Browser, Page } from "@playwright/test";
import {
  createActiveMember,
  createInvitation,
  demoEmail,
  admin,
  ensureCommittee,
  ensurePosition,
  latestSignInLink,
  mailCount,
  supabaseEnv,
  unique,
} from "./helpers/supabase";

// A notice appears after a server round trip (sending the form, or opening a link); on a
// loaded machine the default 5 seconds is not always enough. Only these waits are longer.
const noticeExpect = expect.configure({ timeout: 20_000 });

const NOT_INVITED =
  "This email doesn't have an invitation. Ask an SGA administrator to invite you.";

test.beforeAll(async () => {
  await ensurePosition("E2E President", "leadership", { group: "executive" });
  await ensurePosition("E2E Class of YYYY Senator", "senator", {
    requiresClassYear: true,
  });
  await ensurePosition("E2E Committee Chair", "committee_lead", {
    group: "senate_internal",
    requiresCommittee: true,
  });
  await ensurePosition("E2E Advisor", "viewer", { group: "advisor" });
  await ensureCommittee("E2E Student Services", "e2e-student-services");
});

async function signInAs(page: Page, email: string, next = "/account") {
  const response = await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
  expect(response?.ok()).toBe(true);
}

async function newAdmin(page: Page) {
  const email = demoEmail("admin");
  await createActiveMember({
    email,
    fullName: "Ada Admin",
    positionName: "E2E President",
  });
  await signInAs(page, email, "/settings/members");
  return email;
}

async function freshPage(browser: Browser) {
  const context = await browser.newContext();
  return context.newPage();
}

test("re-inviting after expiry replaces the first positions", async ({
  page,
  browser,
}) => {
  await newAdmin(page);
  const invitee = `${unique("reinvite")}@e2e.example.edu`;

  // First invitation with the wrong position, then it expires.
  await page.getByLabel("Email", { exact: true }).fill(invitee);
  await page.getByLabel("E2E Advisor", { exact: true }).check();
  await page.getByRole("button", { name: "Send invitation" }).click();
  await noticeExpect(page.getByTestId("notice")).toContainText(
    `Invitation sent to ${invitee}.`,
  );
  const { error } = await admin()
    .from("invitations")
    .update({ expires_at: new Date(Date.now() - 86_400_000).toISOString() })
    .eq("email", invitee);
  expect(error).toBeNull();

  // Leadership fixes it by inviting again with the right position.
  await page.goto("/settings/members");
  await page.getByLabel("Email", { exact: true }).fill(invitee);
  await page.getByLabel("E2E Class of YYYY Senator", { exact: true }).check();
  await page
    .getByLabel("Class year for E2E Class of YYYY Senator")
    .fill("2027");
  await page.getByRole("button", { name: "Send invitation" }).click();
  await noticeExpect(page.getByTestId("notice")).toContainText(
    `Invitation sent to ${invitee}.`,
  );
  const link = await page.getByTestId("dev-invite-link").getAttribute("href");

  const guest = await freshPage(browser);
  await guest.goto(link!);
  await guest.getByRole("button", { name: "Accept invitation" }).click();
  await expect(guest).toHaveURL(/\/welcome/);
  await guest.getByLabel("Full name").fill("Rhea Reinvited");
  await guest.getByRole("button", { name: "Confirm and continue" }).click();
  await expect(guest).toHaveURL(/\/account/);
  await expect(guest.getByTestId("positions")).toContainText(
    "E2E Class of 2027 Senator",
  );
  await expect(guest.getByTestId("positions")).not.toContainText("E2E Advisor");
  await expect(guest.getByTestId("tiers")).not.toContainText("Viewer");
});

test("invite, accept and land with exactly the positions' access", async ({
  page,
  browser,
}) => {
  await newAdmin(page);
  const invitee = `${unique("new-senator")}@e2e.example.edu`;

  await page.getByLabel("Email", { exact: true }).fill(invitee);
  await page.getByLabel("Name (optional)").fill("Sam Senator");
  await page.getByLabel("E2E Class of YYYY Senator", { exact: true }).check();
  await page
    .getByLabel("Class year for E2E Class of YYYY Senator")
    .fill("2028");
  await page.getByLabel("E2E Committee Chair", { exact: true }).check();
  await page
    .getByLabel("Committee for E2E Committee Chair")
    .selectOption({ label: "E2E Student Services" });
  await page.getByRole("button", { name: "Send invitation" }).click();

  await noticeExpect(page.getByTestId("notice")).toContainText(
    `Invitation sent to ${invitee}.`,
  );
  const link = await page.getByTestId("dev-invite-link").getAttribute("href");
  expect(link).toContain("/invite/");
  await expect(page.getByTestId(`invitation-${invitee}`)).toContainText(
    "Pending",
  );

  // The invitee has no session: open the link in a clean browser context.
  const guest = await freshPage(browser);
  await guest.goto("/account");
  await expect(guest).toHaveURL(/\/sign-in/);
  await guest.goto(link!);
  await guest.getByRole("button", { name: "Accept invitation" }).click();

  await expect(guest).toHaveURL(/\/welcome/);
  await expect(guest.getByLabel("Full name")).toHaveValue("Sam Senator");
  await guest.getByLabel("Full name").fill("Samuel Senator");
  await guest.getByLabel("Preferred name").fill("Sam");
  await guest.getByRole("button", { name: "Confirm and continue" }).click();

  await expect(guest).toHaveURL(/\/account/);
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText("Sam");
  await expect(guest.getByTestId("positions")).toContainText(
    "E2E Class of 2028 Senator",
  );
  await expect(guest.getByTestId("positions")).toContainText(
    "E2E Committee Chair, E2E Student Services",
  );
  await expect(guest.getByTestId("tiers")).toHaveText(
    /Senator.*Committee Lead|Committee Lead.*Senator/,
  );
  // Shown in words; each item carries its capability code.
  const capabilities = await guest
    .getByTestId("capabilities")
    .locator("[data-capability]")
    .evaluateAll((items) =>
      items.map((i) => i.getAttribute("data-capability")),
    );
  expect(capabilities).toContain("create_initiative");
  expect(capabilities).toContain("manage_committee_roster");
  expect(capabilities).not.toContain("administer");
  expect(capabilities).not.toContain("reports_tab");
  await expect(guest.getByRole("link", { name: "Manage members" })).toHaveCount(
    0,
  );

  // Not an administrator: the members page refuses.
  await guest.goto("/settings/members");
  await expect(
    guest.getByRole("heading", { name: "You don't have access to this page" }),
  ).toBeVisible();

  // The link is single-use.
  await guest.context().clearCookies();
  await guest.goto(link!);
  await noticeExpect(guest.locator("main").getByRole("alert")).toContainText(
    "This invitation has already been used.",
  );
});

test("an uninvited email is refused and no email is sent", async ({ page }) => {
  const stranger = `${unique("stranger")}@e2e.example.edu`;
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(stranger);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await noticeExpect(page.locator("main").getByRole("alert")).toHaveText(
    NOT_INVITED,
  );
  expect(await mailCount(stranger)).toBe(0);
});

test("an invited-but-not-accepted email is told to use the invitation link", async ({
  page,
}) => {
  const email = `${unique("pending")}@e2e.example.edu`;
  await createInvitation({ email, positionName: "E2E Advisor" });
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await noticeExpect(page.locator("main").getByRole("alert")).toContainText(
    "hasn't been accepted yet",
  );
  expect(await mailCount(email)).toBe(0);
});

test("an expired invitation fails with a clear message, and resending fixes it", async ({
  page,
  browser,
}) => {
  const email = `${unique("late")}@e2e.example.edu`;
  const { token } = await createInvitation({
    email,
    positionName: "E2E Advisor",
    expiresInDays: -1,
  });

  const guest = await freshPage(browser);
  await guest.goto(`/invite/${token}`);
  await noticeExpect(guest.locator("main").getByRole("alert")).toHaveText(
    "This invitation has expired. Ask an SGA administrator to resend it.",
  );
  await expect(
    guest.getByRole("button", { name: "Accept invitation" }),
  ).toHaveCount(0);

  // An administrator resends from Settings > Members.
  await newAdmin(page);
  const row = page.getByTestId(`invitation-${email}`);
  await expect(row).toContainText("Expired");
  await row.getByRole("button", { name: "Resend" }).click();
  await noticeExpect(page.getByTestId("notice")).toContainText(
    `Invitation resent to ${email}.`,
  );
  const link = await page.getByTestId("dev-invite-link").getAttribute("href");

  // The old link is dead; the new one works.
  await guest.goto(`/invite/${token}`);
  await noticeExpect(guest.locator("main").getByRole("alert")).toContainText(
    "no longer valid",
  );
  await guest.goto(link!);
  await expect(
    guest.getByRole("button", { name: "Accept invitation" }),
  ).toBeVisible();
});

test("a revoked or unknown invitation link is refused", async ({
  page,
  browser,
}) => {
  const email = `${unique("revoked")}@e2e.example.edu`;
  const { token } = await createInvitation({
    email,
    positionName: "E2E Advisor",
    revoked: true,
  });
  const guest = await freshPage(browser);
  await guest.goto(`/invite/${token}`);
  await noticeExpect(guest.locator("main").getByRole("alert")).toHaveText(
    "This invitation is no longer valid. Ask an SGA administrator to invite you.",
  );
  await guest.goto(`/invite/${unique("made-up")}`);
  await noticeExpect(guest.locator("main").getByRole("alert")).toContainText(
    "no longer valid",
  );

  // Revoking from the UI works too.
  const pending = `${unique("to-revoke")}@e2e.example.edu`;
  const open = await createInvitation({
    email: pending,
    positionName: "E2E Advisor",
  });
  await newAdmin(page);
  await page
    .getByTestId(`invitation-${pending}`)
    .getByRole("button", { name: "Revoke" })
    .click();
  await noticeExpect(page.getByTestId("notice")).toContainText("revoked");
  await guest.goto(`/invite/${open.token}`);
  await noticeExpect(guest.locator("main").getByRole("alert")).toContainText(
    "no longer valid",
  );
});

test("a returning member signs in with an emailed magic link", async ({
  page,
}) => {
  const email = demoEmail("returning");
  await createActiveMember({
    email,
    fullName: "Rita Returning",
    positionName: "E2E Advisor",
  });
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.locator("main").getByRole("status")).toContainText(
    "Check your email",
  );

  const link = await latestSignInLink(email);
  await page.goto(link);
  await expect(page).toHaveURL(/\/account/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Rita Returning",
  );
  await expect(page.getByTestId("tiers")).toHaveText("Viewer");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
});

test("the sign-in page shows a single alert for its notice", async ({
  page,
}) => {
  await page.goto("/sign-in?error=deactivated");
  await noticeExpect(page.locator("main").getByRole("alert")).toHaveCount(1);
  await noticeExpect(page.locator("main").getByRole("alert")).toContainText(
    "deactivated",
  );
});

test("a deactivated member can't sign in, and their records stay", async ({
  page,
  browser,
}) => {
  const email = demoEmail("leaver");
  const { memberId } = await createActiveMember({
    email,
    fullName: "Lee Leaver",
    positionName: "E2E Advisor",
  });

  // The member has a live session.
  const member = await freshPage(browser);
  await signInAs(member, email);
  await expect(member.getByRole("heading", { level: 1 })).toHaveText(
    "Lee Leaver",
  );

  // Leadership deactivates them in Settings > Members.
  await newAdmin(page);
  const row = page.getByTestId(`member-${email}`);
  await row.getByRole("button", { name: "Deactivate" }).click();
  await noticeExpect(page.getByTestId("notice")).toContainText(
    "Their records are kept",
  );
  await expect(row).toContainText("Deactivated");

  // The live session is ended on the next request.
  await member.goto("/account");
  await expect(member).toHaveURL(/\/sign-in\?error=deactivated/);
  await noticeExpect(member.locator("main").getByRole("alert")).toContainText(
    "deactivated",
  );

  // A fresh sign-in is refused, and no email is sent.
  await member.getByLabel("Email").fill(email);
  await member.getByRole("button", { name: "Email me a sign-in link" }).click();
  await noticeExpect(member.locator("main").getByRole("alert")).toContainText(
    "has been deactivated",
  );
  expect(await mailCount(email)).toBe(0);

  // Even the dev shortcut refuses them.
  const dev = await member.request.get(
    `/dev/sign-in?email=${encodeURIComponent(email)}`,
    { maxRedirects: 0 },
  );
  expect(dev.status()).toBe(403);

  // The member row and authorship are intact.
  const { data } = await admin()
    .from("members")
    .select("status, email, deactivated_at")
    .eq("id", memberId)
    .single();
  expect(data?.status).toBe("deactivated");
  expect(data?.deactivated_at).not.toBeNull();

  // Reactivating restores access.
  await row.getByRole("button", { name: "Reactivate" }).click();
  await expect(row).toContainText("Active");
  await signInAs(member, email);
  await expect(member.getByRole("heading", { level: 1 })).toHaveText(
    "Lee Leaver",
  );
});

test("the dev sign-in shortcut refuses real (non-demo) emails", async ({
  request,
}) => {
  const response = await request.get("/dev/sign-in?email=someone@jhu.edu", {
    maxRedirects: 0,
  });
  expect(response.status()).toBe(403);
});

test("the public Auth API cannot create users (signup disabled)", async ({
  request,
}) => {
  const { url, anonKey } = supabaseEnv();
  const headers = { apikey: anonKey, "Content-Type": "application/json" };
  const email = `${unique("sneaky")}@e2e.example.edu`;
  const signup = await request.post(`${url}/auth/v1/signup`, {
    headers,
    data: { email, password: "Sup3rSecret!x" },
  });
  expect(signup.status()).toBe(422);
  const otp = await request.post(`${url}/auth/v1/otp`, {
    headers,
    data: { email, create_user: true },
  });
  expect(otp.status()).toBe(422);
  const { data } = await admin()
    .from("members")
    .select("id")
    .eq("email", email);
  expect(data).toEqual([]);
});
