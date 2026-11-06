import type { APIResponse, Page } from "@playwright/test";
import { expect as baseExpect, test } from "./helpers/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  ensureCommittee,
  ensurePosition,
  unique,
} from "./helpers/supabase";
import {
  architectureKeys,
  cellOf,
  MATRIX,
  matrixProblems,
  TIERS,
  type Cell,
  type MatrixRowId,
  type Tier,
} from "./helpers/matrix";

// Task 10.1, the access matrix (ARCHITECTURE.md 5.2) through the UI. One test per cell: the
// table in e2e/helpers/matrix.ts lists every row and tier, this file generates a test for each
// and the last two tests fail when the table drifts from the architecture document or when a
// cell was not run. Each test signs in as a member made here for that tier (never the demo
// seed's, so no sign-in clashes with other specs) and only reads: the fixtures are created
// once with the service role, named "E2E ..." so e2e/helpers/cleanup.ts removes them, and no
// shared setting is touched.
const expect = baseExpect.configure({ timeout: 20_000 });
test.setTimeout(180_000);
// One worker runs the whole file, in order, so the fixtures below are made once.
test.describe.configure({ mode: "serial" });

type Who = { email: string; fullName: string; memberId: string };
type Fixtures = {
  members: Record<Tier, Who>;
  owner: Who;
  committeeA: string;
  committeeB: string;
  /** Per tier: an initiative that tier's member originated and leads. */
  mine: Record<Tier, { ref: string; title: string }>;
  /** Per tier: an initiative another member originated and this member leads. */
  led: Record<Tier, { ref: string; title: string }>;
  /** Another member's initiative supported by committee A. */
  inCommitteeA: { ref: string; title: string };
  /** Another member's initiative with no tie to the test members or committee A. */
  other: { ref: string; title: string };
  communication: { ref: string; subject: string };
  contact: { ref: string };
  decision: { ref: string; title: string };
  taskTitle: string;
  notes: Record<Tier, { personal: string; shared: string }>;
  ownerNotes: { personal: string; shared: string };
  /** Per tier below Leadership: a member whose position is in the Finance committee. */
  financeMembers: Record<Exclude<Tier, "leadership">, Who>;
  financeRequest: { ref: string; title: string };
  /** Minutes uploaded by the owner to a committee of their own, and who is affiliated with it. */
  minutes: {
    committeeId: string;
    shared: { id: string; title: string };
    /** Per tier below Leadership: a member of the minutes committee. */
    affiliated: Record<Exclude<Tier, "leadership">, Who>;
    /** Per tier that can upload: minutes that tier's unaffiliated member uploaded. */
    own: Record<string, { id: string; title: string }>;
  };
};

let F: Fixtures;

const POSITIONS: Record<Tier, string> = {
  viewer: "E2E Perm Viewer",
  executive: "E2E Perm Executive",
  senator: "E2E Perm Senator",
  committee_lead: "E2E Perm Chair",
  leadership: "E2E Perm Leadership",
};

async function makeInitiative(
  title: string,
  originatorId: string,
  leadId: string,
  committees: string[] = [],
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
  const { data, error } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title,
      description: "Created by an end-to-end permission test.",
      originating_member_id: originatorId,
      category_id: category.data!.id,
      status_id: status.data!.id,
      target_date: "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
    })
    .select("id, ref, title")
    .single();
  if (error) throw error;
  const { error: ownersError } = await db.from("initiative_owners").insert([
    { initiative_id: data!.id, role: "lead", member_id: leadId },
    ...committees.map((committee_id) => ({
      initiative_id: data!.id,
      role: "supporter" as const,
      committee_id,
    })),
  ]);
  if (ownersError) throw ownersError;
  return { ref: data!.ref, title: data!.title };
}

test.beforeAll(async () => {
  const db = admin();
  await ensurePosition(POSITIONS.viewer, "viewer", { group: "advisor" });
  await ensurePosition(POSITIONS.executive, "executive", {
    group: "executive",
  });
  await ensurePosition(POSITIONS.senator, "senator");
  await ensurePosition(POSITIONS.committee_lead, "committee_lead", {
    group: "senate_internal",
    requiresCommittee: true,
  });
  await ensurePosition(POSITIONS.leadership, "leadership", {
    group: "executive",
  });
  const committeeA = await ensureCommittee("E2E Perm A", "e2e-perm-a");
  const committeeB = await ensureCommittee("E2E Perm B", "e2e-perm-b");

  const make = async (key: string, positionName: string): Promise<Who> => {
    const email = demoEmail(`e2e-perm-${key}`);
    const fullName = `E2E Perm ${key} ${unique("m").slice(2)}`;
    const created = await createActiveMember({ email, fullName, positionName });
    return { email, fullName, memberId: created.memberId };
  };
  const members = {} as Record<Tier, Who>;
  for (const tier of TIERS)
    // A chair needs a committee, which the helper cannot give: they start as a Senator (a
    // lower tier, so nothing is added) and get the chair position with its committee below.
    members[tier] = await make(
      tier,
      tier === "committee_lead" ? POSITIONS.senator : POSITIONS[tier],
    );
  const owner = await make("owner", POSITIONS.senator);

  const chairPosition = await db
    .from("positions")
    .select("id")
    .eq("name", POSITIONS.committee_lead)
    .single();
  const { error: chairError } = await db.from("member_positions").insert({
    member_id: members.committee_lead.memberId,
    position_id: chairPosition.data!.id,
    committee_id: committeeA,
  });
  if (chairError) throw chairError;

  const tag = unique("Perm").slice(5);
  const mine = {} as Fixtures["mine"];
  const led = {} as Fixtures["led"];
  for (const tier of TIERS) {
    const id = members[tier].memberId;
    mine[tier] = await makeInitiative(`E2E ${tag} mine ${tier}`, id, id);
    led[tier] = await makeInitiative(
      `E2E ${tag} led ${tier}`,
      owner.memberId,
      id,
    );
  }
  const inCommitteeA = await makeInitiative(
    `E2E ${tag} committee A`,
    owner.memberId,
    owner.memberId,
    [committeeA],
  );
  const other = await makeInitiative(
    `E2E ${tag} other`,
    owner.memberId,
    owner.memberId,
    [committeeB],
  );

  // A communication and a decision the owner made, a contact to open, a follow-up with no record.
  const [channel, commStatus] = await Promise.all([
    db
      .from("communication_channels")
      .select("id")
      .eq("is_archived", false)
      .limit(1)
      .single(),
    db.from("communication_statuses").select("id").limit(1).single(),
  ]);
  const { data: department } = await db
    .from("departments")
    .insert({ ref: "", name: `E2E ${tag} Department` })
    .select("id")
    .single();
  const { data: contact, error: contactError } = await db
    .from("contacts")
    .insert({
      ref: "",
      full_name: `E2E ${tag} Contact`,
      department_id: department!.id,
    })
    .select("id, ref")
    .single();
  if (contactError) throw contactError;
  const subject = `E2E ${tag} communication`;
  const { data: communication, error: commError } = await db
    .from("communications")
    .insert({
      ref: "",
      subject,
      summary: "Created by an end-to-end permission test.",
      contact_id: contact!.id,
      department_id: department!.id,
      channel_id: channel.data!.id,
      status_id: commStatus.data!.id,
      responsible_member_id: owner.memberId,
      created_by: owner.memberId,
    })
    .select("ref")
    .single();
  if (commError) throw commError;
  const decisionTitle = `E2E ${tag} decision`;
  const { data: decision, error: decisionError } = await db
    .from("decisions")
    .insert({
      ref: "",
      title: decisionTitle,
      decided_by: "E2E Perm Committee",
      created_by: owner.memberId,
    })
    .select("ref")
    .single();
  if (decisionError) throw decisionError;
  const taskTitle = `E2E ${tag} private follow-up`;
  const { error: taskError } = await db.from("tasks").insert({
    ref: "",
    title: taskTitle,
    owner_id: owner.memberId,
    created_by: owner.memberId,
    due_date: "2035-06-01",
  });
  if (taskError) throw taskError;

  const noteText = (kind: string, key: string) =>
    `E2E ${tag} ${kind} note of ${key}`;
  const notes = {} as Fixtures["notes"];
  let ownerNotes = { personal: "", shared: "" };
  const rows: {
    owner_id: string;
    visibility: "personal" | "shared";
    title: string;
    body: string;
  }[] = [];
  for (const tier of [...TIERS, "owner"] as const) {
    const id = tier === "owner" ? owner.memberId : members[tier].memberId;
    const pair = {
      personal: noteText("personal", tier),
      shared: noteText("shared", tier),
    };
    if (tier !== "owner") notes[tier] = pair;
    else ownerNotes = pair;
    rows.push(
      {
        owner_id: id,
        visibility: "personal",
        title: pair.personal,
        body: `${pair.personal} body`,
      },
      {
        owner_id: id,
        visibility: "shared",
        title: pair.shared,
        body: `${pair.shared} body`,
      },
    );
  }
  const { error: notesError } = await db.from("notebook_entries").insert(rows);
  if (notesError) throw notesError;

  // Finance: a position per tier affiliated with the Finance committee, one member in each,
  // and a request to open.
  const { data: financeCommittee } = await db
    .from("committees")
    .select("id")
    .eq("slug", "finance")
    .single();
  const financeMembers = {} as Fixtures["financeMembers"];
  for (const tier of TIERS) {
    if (tier === "leadership") continue;
    const positionName = `E2E Perm Finance ${tier}`;
    const found = await db
      .from("positions")
      .select("id")
      .eq("name", positionName)
      .maybeSingle();
    if (!found.data) {
      const { error } = await db.from("positions").insert({
        name: positionName,
        tier,
        position_group:
          tier === "viewer"
            ? "advisor"
            : tier === "executive"
              ? "executive"
              : tier === "committee_lead"
                ? "senate_internal"
                : "senate_external",
        committee_id: financeCommittee!.id,
      });
      if (error && error.code !== "23505") throw error;
    }
    const email = demoEmail(`e2e-perm-fin-${tier}`);
    const fullName = `E2E Perm Fin ${tier} ${unique("m").slice(2)}`;
    const created = await createActiveMember({ email, fullName, positionName });
    financeMembers[tier] = { email, fullName, memberId: created.memberId };
  }
  const { data: financeStatus } = await db
    .from("finance_statuses")
    .select("id")
    .eq("is_default", true)
    .single();
  const financeTitle = `E2E ${tag} finance request`;
  const { data: financeRow, error: financeError } = await db
    .from("finance_requests")
    .insert({
      ref: "",
      title: financeTitle,
      description: "Created by an end-to-end permission test.",
      requested_amount_cents: 12_300,
      status_id: financeStatus!.id,
      status_changed_at: new Date().toISOString(),
      sga_contact_member_id: owner.memberId,
    })
    .select("ref")
    .single();
  if (financeError) throw financeError;

  // Minutes: a committee, minutes the owner uploaded with one pending item, a member of that
  // committee in each tier, and minutes each uploading tier's own member uploaded to it.
  const minutesCommittee = await ensureCommittee(
    `E2E Perm Minutes ${tag}`,
    `e2e-perm-minutes-${tag.toLowerCase()}`,
  );
  const makeMinutes = async (uploader: string, title: string) => {
    const { data, error } = await db
      .from("meeting_minutes")
      .insert({
        committee_id: minutesCommittee,
        meeting_date: "2026-11-01",
        title,
        pasted_text: "TASK: nothing",
        model: "e2e-minutes-model",
        uploaded_by: uploader,
      })
      .select("id")
      .single();
    if (error) throw error;
    return { id: data!.id, title };
  };
  const sharedMinutes = await makeMinutes(
    owner.memberId,
    `E2E ${tag} shared minutes`,
  );
  const { error: suggestionError } = await db
    .from("minutes_suggestions")
    .insert({
      minutes_id: sharedMinutes.id,
      kind: "task",
      title: `E2E ${tag} pending item`,
    });
  if (suggestionError) throw suggestionError;
  const affiliated = {} as Fixtures["minutes"]["affiliated"];
  const ownMinutes = {} as Fixtures["minutes"]["own"];
  for (const tier of TIERS) {
    if (tier === "leadership") continue;
    const email = demoEmail(`e2e-perm-min-${tier}`);
    const fullName = `E2E Perm Min ${tier} ${unique("m").slice(2)}`;
    const created = await createActiveMember({
      email,
      fullName,
      positionName:
        tier === "committee_lead" ? POSITIONS.senator : POSITIONS[tier],
    });
    affiliated[tier] = { email, fullName, memberId: created.memberId };
    const { error } = await db
      .from("committee_memberships")
      .insert({ committee_id: minutesCommittee, member_id: created.memberId });
    if (error) throw error;
    if (tier !== "viewer")
      ownMinutes[tier] = await makeMinutes(
        members[tier].memberId,
        `E2E ${tag} own minutes ${tier}`,
      );
  }

  F = {
    minutes: {
      committeeId: minutesCommittee,
      shared: sharedMinutes,
      affiliated,
      own: ownMinutes,
    },
    financeMembers,
    financeRequest: { ref: financeRow!.ref, title: financeTitle },
    members,
    owner,
    committeeA,
    committeeB,
    mine,
    led,
    inCommitteeA,
    other,
    communication: { ref: communication!.ref, subject },
    contact: { ref: contact!.ref },
    decision: { ref: decision!.ref, title: decisionTitle },
    taskTitle,
    notes,
    ownerNotes,
  };
});

// ---------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------

async function signIn(page: Page, tier: Tier, next: string) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(F.members[tier].email)}&next=${encodeURIComponent(next)}`,
  );
}

async function signInAs(page: Page, email: string, next: string) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

const denied = (page: Page) =>
  page.getByRole("heading", { name: "You don't have access to this page" });

/** Opens `path` and checks the access page shows exactly when it should. */
async function expectPage(page: Page, path: string, allowed: boolean) {
  const response = await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  if (allowed) {
    expect(response?.status(), path).toBeLessThan(400);
    await expect(denied(page), path).toHaveCount(0);
  } else {
    await expect(denied(page), path).toBeVisible();
  }
}

async function status(page: Page, path: string): Promise<APIResponse> {
  return page.request.get(path);
}

async function expectExport(
  page: Page,
  path: string,
  allowed: boolean,
  refused: number[] = [403],
) {
  const response = await status(page, path);
  if (allowed) expect(response.status(), path).toBe(200);
  else
    expect(refused, `${path} -> ${response.status()}`).toContain(
      response.status(),
    );
  return response;
}

const sidebar = (page: Page) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("link");

async function sidebarHas(page: Page, label: string) {
  const names = (await sidebar(page).allInnerTexts()).map((t) => t.trim());
  return names.includes(label);
}

/** Whether the +New menu offers the entry; false when the member has no +New button at all. */
async function newMenuHas(page: Page, label: string): Promise<boolean> {
  const button = page.getByRole("banner").getByRole("button", { name: /^New/ });
  if ((await button.count()) === 0) return false;
  const menu = page.getByRole("dialog", { name: "New", exact: true });
  await button.click();
  await expect(menu).toBeVisible();
  const offered =
    (await menu
      .getByRole("button", { name: new RegExp(`^${label}`) })
      .count()) > 0;
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  return offered;
}

const NEW_LOG_LABELS = [
  "Log communication",
  "Add contact",
  "Record decision",
  "Add follow-up",
  "Record meeting outcome",
  "Upload or link document",
  "Upload minutes",
];

/** True when the page has the control; reads after the page's heading has rendered. */
async function has(
  page: Page,
  path: string,
  finder: (p: Page) => number | Promise<number>,
) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  return (await finder(page)) > 0;
}

const link = (name: string | RegExp) => (p: Page) =>
  p.getByRole("link", { name, exact: typeof name === "string" }).count();
const button = (name: string | RegExp) => (p: Page) =>
  p.getByRole("button", { name, exact: typeof name === "string" }).count();

const on = (cell: Cell) => cell !== "no";

type Ctx = { page: Page; tier: Tier; cell: Cell };

// ---------------------------------------------------------------------------------------
// One check per matrix row; each is run once per tier with that tier's cell.
// ---------------------------------------------------------------------------------------

const CHECKS: Record<MatrixRowId, (ctx: Ctx) => Promise<void>> = {
  // Tabs, direct URLs, record pages, search results and list exports are open to every tier.
  async view_records({ page, tier, cell }) {
    const allowed = on(cell);
    await signIn(page, tier, "/");
    for (const label of [
      "Home Dashboard",
      "Initiatives",
      "Communications",
      "Committees",
      "Contacts and Departments",
      "Calendar and Follow-Ups",
    ])
      expect(await sidebarHas(page, label), label).toBe(allowed);
    for (const path of [
      "/",
      "/initiatives",
      "/communications",
      "/committees?all=1",
      "/contacts",
      "/decisions",
      `/initiatives/${F.other.ref}`,
      `/communications/${F.communication.ref}`,
      `/contacts/${F.contact.ref}`,
      `/decisions/${F.decision.ref}`,
      `/committees/${F.committeeB}`,
    ])
      await expectPage(page, path, allowed);
    // Search lists the record.
    const found = await page.request.get(
      `/api/search?q=${encodeURIComponent(F.other.title)}&limit=25`,
    );
    expect(found.status()).toBe(200);
    expect(await found.text()).toContain(F.other.ref);
    // List exports and the initiative PDF carry the record.
    // The initiative list's default scope is the member's own, so its file holds those.
    const initiatives = await expectExport(
      page,
      "/api/export/csv/initiatives",
      allowed,
    );
    expect(await initiatives.text()).toMatch(/INI-\d+/);
    const decisions = await expectExport(
      page,
      "/api/export/csv/decisions",
      allowed,
    );
    expect(await decisions.text()).toContain(F.decision.ref);
    const pdf = await expectExport(
      page,
      `/api/export/pdf/initiative/${F.other.ref}`,
      allowed,
    );
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  },

  async create_initiative({ page, tier, cell }) {
    const allowed = on(cell);
    await signIn(page, tier, "/initiatives");
    expect(await newMenuHas(page, "New initiative")).toBe(allowed);
    await expectPage(page, "/initiatives/new", allowed);
  },

  // Own initiatives, committee initiatives, any: judged on four initiatives.
  async edit_initiative({ page, tier, cell }) {
    await signIn(page, tier, "/initiatives");
    const edit = link("Edit all fields");
    const expected = {
      mine: on(cell),
      led: on(cell),
      inCommitteeA: cell === "committee" || cell === "any",
      other: cell === "any",
    };
    const targets = {
      mine: F.mine[tier],
      led: F.led[tier],
      inCommitteeA: F.inCommitteeA,
      other: F.other,
    };
    for (const key of Object.keys(targets) as (keyof typeof targets)[]) {
      const ref = targets[key].ref;
      expect(
        await has(page, `/initiatives/${ref}`, edit),
        `${key} edit link`,
      ).toBe(expected[key]);
      await expectPage(page, `/initiatives/${ref}/edit`, expected[key]);
    }
    // "Post update" in +New is offered to anyone who can edit some initiative.
    await page.goto("/initiatives");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await newMenuHas(page, "Post update")).toBe(on(cell));
  },

  // Abandon: originated only (D7), Leadership any. The Abandon button shows when allowed.
  async abandon_initiative({ page, tier, cell }) {
    await signIn(page, tier, "/initiatives");
    const abandon = button("Abandon");
    const expected = {
      mine: on(cell),
      led: cell === "any",
      other: cell === "any",
    };
    const targets = { mine: F.mine[tier], led: F.led[tier], other: F.other };
    for (const key of Object.keys(targets) as (keyof typeof targets)[])
      expect(
        await has(page, `/initiatives/${targets[key].ref}`, abandon),
        `${key} abandon button`,
      ).toBe(expected[key]);
  },

  async log_records({ page, tier, cell }) {
    const allowed = on(cell);
    await signIn(page, tier, "/initiatives");
    for (const label of NEW_LOG_LABELS)
      expect(await newMenuHas(page, label), label).toBe(allowed);
    for (const path of ["/contacts/new", "/departments/new", "/decisions/new"])
      await expectPage(page, path, allowed);
    expect(
      await has(
        page,
        `/initiatives/${F.other.ref}`,
        button(/^Log communication/),
      ),
    ).toBe(allowed);
    expect(await has(page, `/contacts/${F.contact.ref}`, link(/^Edit/))).toBe(
      allowed,
    );
  },

  // Request an update: a Committee Lead for their committees' initiatives, Leadership any.
  async request_update({ page, tier, cell }) {
    await signIn(page, tier, "/initiatives");
    const request = button(/^Request update/);
    const expected = {
      inCommitteeA: cell === "committee" || cell === "any",
      other: cell === "any",
    };
    expect(
      await has(page, `/initiatives/${F.inCommitteeA.ref}`, request),
      "committee A initiative",
    ).toBe(expected.inCommitteeA);
    expect(
      await has(page, `/initiatives/${F.other.ref}`, request),
      "other committee's initiative",
    ).toBe(expected.other);
  },

  // Calendar: everyone's own items; Leadership picks any member or everyone.
  async calendar({ page, tier, cell }) {
    const all = cell === "all";
    await signIn(page, tier, "/calendar");
    await expect(
      page.getByRole("heading", { level: 1, name: "Calendar and Follow-Ups" }),
    ).toBeVisible();
    expect((await page.getByText("Whose calendar").count()) > 0).toBe(all);
    // Someone else's follow-up (no linked record) shows only to Leadership, even when the
    // URL asks for everyone's.
    await page.goto("/calendar?member=all");
    await expect(
      page.getByRole("heading", { level: 1, name: "Calendar and Follow-Ups" }),
    ).toBeVisible();
    await expect(
      page.getByText(/deadlines, target dates and meetings/),
    ).toContainText(all ? "Everyone's" : "Your");
    const csv = await page.request.get("/api/export/csv/tasks?member=all");
    expect(csv.status()).toBe(200);
    expect((await csv.text()).includes(F.taskTitle)).toBe(all);
    const html = await (await page.request.get("/calendar?member=all")).text();
    expect(html.includes(F.taskTitle)).toBe(all);
  },

  // Senator report in My Work, and the same report's exports.
  async senator_report({ page, tier, cell }) {
    const allowed = on(cell);
    await signIn(page, tier, "/my-work");
    await expect(
      page.getByRole("heading", { level: 1, name: "My Work" }),
    ).toBeVisible();
    if (allowed)
      await expect(
        page.getByRole("heading", { name: "Senator report" }).first(),
      ).toBeVisible();
    else
      await expect(
        page.getByRole("heading", { name: /Senator report/ }),
      ).toHaveCount(0);
    const mine = F.members[tier].memberId;
    await expectExport(
      page,
      `/api/export/csv/report?report=senator&subject=${mine}`,
      allowed,
    );
    await expectExport(
      page,
      `/api/export/pdf/report?report=senator&subject=${mine}`,
      allowed,
    );
    // Another Senator's report is Leadership's alone.
    await expectExport(
      page,
      `/api/export/csv/report?report=senator&subject=${F.owner.memberId}`,
      tier === "leadership",
    );
  },

  // Committee report: in the Committees tab for the committees a lead leads, any for Leadership.
  async committee_report({ page, tier, cell }) {
    const ownA = cell === "committee" || cell === "any";
    const anyB = cell === "any";
    await signIn(page, tier, `/committees/${F.committeeA}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "Committee sections" });
    expect((await tabs.getByRole("link", { name: "Report" }).count()) > 0).toBe(
      ownA,
    );
    await page.goto(`/committees/${F.committeeA}?tab=report&report=1`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // The report is generated only where it is offered; by URL elsewhere it never renders.
    const report = page.getByRole("region", { name: "E2E Perm A report" });
    if (ownA) await expect(report).toBeVisible();
    else {
      await expect(report).toHaveCount(0);
      await expect(page.getByTestId("report-chart")).toHaveCount(0);
    }
    // Another committee's report.
    await page.goto(`/committees/${F.committeeB}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      await page
        .getByRole("navigation", { name: "Committee sections" })
        .getByRole("link", { name: "Report" })
        .count(),
    ).toBe(anyB ? 1 : 0);
    for (const kind of ["csv", "pdf"]) {
      await expectExport(
        page,
        `/api/export/${kind}/report?report=committee&subject=${F.committeeA}`,
        ownA,
      );
      await expectExport(
        page,
        `/api/export/${kind}/report?report=committee&subject=${F.committeeB}`,
        anyB,
      );
    }
  },

  // Reports and Analytics tab: nav link, URLs (including the custom builder), exports.
  async reports_tab({ page, tier, cell }) {
    const allowed = on(cell);
    await signIn(page, tier, "/");
    expect(await sidebarHas(page, "Reports and Analytics")).toBe(allowed);
    await expectPage(page, "/reports", allowed);
    await expectPage(page, "/reports?report=senator", allowed);
    await expectPage(page, "/reports/builder", allowed);
    await expectExport(
      page,
      "/api/export/csv/report?report=organization",
      allowed,
    );
    await expectExport(
      page,
      "/api/export/pdf/report?report=organization",
      allowed,
    );
    if (allowed) {
      await page.goto("/reports");
      const tabs = page.getByRole("navigation", { name: "Reports" });
      for (const name of ["Organization", "Senator", "Committee", "Custom"])
        await expect(tabs.getByRole("link", { name })).toBeVisible();
    }
  },

  // Settings and Administration: nav, every settings URL, the end-of-term export.
  async administer({ page, tier, cell }) {
    const allowed = on(cell);
    await signIn(page, tier, "/");
    expect(await sidebarHas(page, "Settings and Administration")).toBe(allowed);
    for (const path of [
      "/settings",
      "/settings/members",
      "/settings/positions",
      "/settings/lists",
      "/settings/custom-fields",
      "/settings/reminders",
      "/settings/branding",
      "/settings/autofill",
    ])
      await expectPage(page, path, allowed);
    await page.goto("/settings");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (allowed) await expect(page.getByTestId("export-term")).toBeVisible();
    else await expect(page.getByTestId("export-term")).toHaveCount(0);
    const term = await page.request.get("/api/export/term");
    expect(term.status()).toBe(allowed ? 200 : 403);
    if (allowed) expect(term.headers()["content-type"]).toContain("zip");
  },

  // Committee roster: the Assignments tab of a committee the member leads; Leadership any.
  async committee_roster({ page, tier, cell }) {
    const ownA = cell === "committee" || cell === "any";
    await signIn(page, tier, `/committees/${F.committeeA}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "Committee sections" });
    expect(
      (await tabs.getByRole("link", { name: "Assignments" }).count()) > 0,
    ).toBe(ownA);
    // By URL the tab is ignored where it is not offered.
    for (const [id, offered] of [
      [F.committeeA, ownA],
      [F.committeeB, cell === "any"],
    ] as const) {
      await page.goto(`/committees/${id}?tab=assignments`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const current = page
        .getByRole("navigation", { name: "Committee sections" })
        .locator("[aria-current=page]");
      await expect(current).toHaveText(offered ? "Assignments" : "Members");
    }
  },

  // Relationship owners (liaisons) on a contact and a department.
  async assign_liaisons({ page, tier, cell }) {
    const allowed = on(cell);
    await signIn(page, tier, `/contacts/${F.contact.ref}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      (await page.getByRole("button", { name: "Assign owner" }).count()) > 0,
    ).toBe(allowed);
  },

  // Editing and closing others' communications, decisions and documents.
  async edit_any_record({ page, tier, cell }) {
    const allowed = on(cell);
    await signIn(page, tier, `/decisions/${F.decision.ref}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      (await page.getByRole("link", { name: "Edit", exact: true }).count()) > 0,
    ).toBe(allowed);
    await expectPage(page, `/decisions/${F.decision.ref}/edit`, allowed);
    await page.goto(`/communications/${F.communication.ref}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      (await page.getByRole("button", { name: /^Edit subject/i }).count()) > 0,
    ).toBe(allowed);
  },

  // Personal notes: only their owner reads them, by any route, Leadership included.
  async personal_notebook({ page, tier }) {
    await signIn(page, tier, "/my-work");
    const own = F.notes[tier].personal;
    const notebook = page.getByRole("region", { name: "Notebook" });
    await expect(
      notebook.getByRole("textbox", { name: "Title", exact: true }),
    ).toHaveValue(own);
    const others = [
      F.ownerNotes.personal,
      ...TIERS.filter((t) => t !== tier).map((t) => F.notes[t].personal),
    ];
    const html = await (await page.request.get("/my-work")).text();
    for (const text of others) expect(html).not.toContain(text);
    // Search never lists a personal note, the member's own included.
    for (const text of [own, ...others]) {
      const found = await page.request.get(
        `/api/search?q=${encodeURIComponent(text)}&limit=25`,
      );
      expect(found.status()).toBe(200);
      const body = await found.text();
      expect(body).not.toContain(text);
    }
    // No list export carries one.
    for (const kind of [
      "initiatives",
      "communications",
      "contacts",
      "departments",
      "decisions",
      "tasks",
      "members",
      "committees",
    ]) {
      const csv = await page.request.get(`/api/export/csv/${kind}`);
      expect(csv.status(), kind).toBe(200);
      const text = await csv.text();
      for (const note of [own, ...others]) expect(text).not.toContain(note);
    }
  },

  // Shared notes: each member's own; Leadership also reads everyone's.
  async shared_notebook({ page, tier, cell }) {
    const reads = cell === "all";
    await signIn(page, tier, "/my-work");
    const notebook = page.getByRole("region", { name: "Notebook" });
    await notebook.getByRole("tab", { name: "Shared" }).click();
    await expect(
      notebook.getByRole("textbox", { name: "Title", exact: true }),
    ).toHaveValue(F.notes[tier].shared);
    const others = notebook.getByRole("region", {
      name: "Shared by other members",
    });
    if (reads) {
      await expect(others).toContainText(F.ownerNotes.shared);
      await expect(others).toContainText(F.notes.viewer.shared);
    } else await expect(others).toHaveCount(0);
    const html = await (await page.request.get("/my-work")).text();
    expect(html.includes(F.ownerNotes.shared)).toBe(reads);
    // The page's own text stays out of search for everyone.
    const found = await page.request.get(
      `/api/search?q=${encodeURIComponent(F.ownerNotes.shared)}&limit=25`,
    );
    expect(await found.text()).not.toContain(F.ownerNotes.shared);
  },

  // Finance: Leadership by tier; every other tier only through a position in the Finance
  // committee. A Viewer with one can read and not attach or link (log_records).
  async finance({ page, tier, cell }) {
    const request = `/finance/${F.financeRequest.ref}`;
    const holds = async (email: string) => {
      await signInAs(page, email, "/");
      return sidebarHas(page, "Finance");
    };
    if (cell === "yes") {
      expect(await holds(F.members[tier].email)).toBe(true);
      await expectPage(page, "/finance", true);
      await expectPage(page, request, true);
      await expect(
        page.getByRole("button", { name: "Attach document" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Link records" }),
      ).toBeVisible();
      const search = await page.request.get(
        `/api/search?q=${encodeURIComponent(F.financeRequest.title)}&limit=25`,
      );
      expect(await search.text()).toContain(F.financeRequest.ref);
      return;
    }
    const t = tier as Exclude<Tier, "leadership">;
    // Without a Finance position: no tab, the access page, no search hit, no CSV.
    expect(await holds(F.members[t].email)).toBe(false);
    await expectPage(page, "/finance", false);
    await expectPage(page, request, false);
    const hidden = await page.request.get(
      `/api/search?q=${encodeURIComponent(F.financeRequest.title)}&limit=25`,
    );
    expect(await hidden.text()).not.toContain(F.financeRequest.ref);
    // With one: the tab, the list and the request.
    expect(await holds(F.financeMembers[t].email)).toBe(true);
    await expectPage(page, "/finance", true);
    await expect(
      page.getByRole("button", { name: "New request" }),
    ).toBeVisible();
    await expectPage(page, request, true);
    const attaches = tier !== "viewer";
    await expect(
      page.getByRole("button", { name: "Attach document" }),
    ).toHaveCount(attaches ? 1 : 0);
    await expect(
      page.getByRole("button", { name: "Link records" }),
    ).toHaveCount(attaches ? 1 : 0);
    const found = await page.request.get(
      `/api/search?q=${encodeURIComponent(F.financeRequest.title)}&limit=25`,
    );
    expect(await found.text()).toContain(F.financeRequest.ref);
  },

  // Meeting minutes: upload needs log_records; reading is the uploader, anyone affiliated with
  // the committee, and Leadership (edit_any_record). Everyone else gets a 404 and no tab.
  async minutes({ page, tier, cell }) {
    const m = F.minutes;
    const uploads = tier !== "viewer";
    const committee = `/committees/${m.committeeId}`;
    const uploadHeading = (p: Page) =>
      p.getByRole("heading", { name: "You can't upload minutes" });
    const tab = (p: Page) =>
      p
        .getByRole("navigation", { name: "Committee sections" })
        .getByRole("link", { name: "Minutes" });

    if (cell === "yes") {
      await signIn(page, tier, `/minutes/${m.shared.id}`);
      await expect(
        page.getByRole("heading", { level: 1, name: m.shared.title }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /^Accept .*pending item$/ }).first(),
      ).toBeVisible();
      await expectPage(page, `/minutes/${m.own.senator!.id}`, true);
      await expectPage(page, "/minutes/new", true);
      await expect(uploadHeading(page)).toHaveCount(0);
      await page.goto(`${committee}?tab=minutes`);
      await expect(tab(page)).toBeVisible();
      await expect(page.getByText(m.shared.title)).toBeVisible();
      await expect(page.getByText(m.own.senator!.title)).toBeVisible();
      expect(await newMenuHas(page, "Upload minutes")).toBe(true);
      // Removing minutes is Leadership's alone (task 15.1).
      await page.goto(`/minutes/${m.shared.id}`);
      await expect(
        page.getByRole("button", { name: "Remove minutes" }),
      ).toBeVisible();
      return;
    }

    // Not affiliated: no upload for a Viewer, the +New entry otherwise; others' minutes are
    // not found and have no tab; the member's own are readable.
    await signIn(page, tier, "/");
    expect(await newMenuHas(page, "Upload minutes")).toBe(uploads);
    await page.goto("/minutes/new");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(uploadHeading(page)).toHaveCount(uploads ? 0 : 1);
    // The page streams, so the status stays 200; the minutes themselves must not appear.
    await page.goto(`/minutes/${m.shared.id}`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(m.shared.title)).toHaveCount(0);
    await expect(page.getByTestId("suggestion")).toHaveCount(0);
    expect(await page.content()).not.toContain(m.shared.title);
    await page.goto(`${committee}?tab=minutes`);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByText(m.shared.title)).toHaveCount(0);
    if (uploads) {
      const own = m.own[tier]!;
      await expectPage(page, `/minutes/${own.id}`, true);
      await expect(
        page.getByRole("heading", { level: 1, name: own.title }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Remove minutes" }),
      ).toHaveCount(0);
    }

    // Affiliated with the committee: reads the owner's minutes and the tab; Viewer cannot
    // upload or decide an item, the other tiers can.
    const t = tier as Exclude<Tier, "leadership">;
    await signInAs(page, m.affiliated[t].email, `${committee}?tab=minutes`);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(tab(page)).toBeVisible();
    await expect(page.getByText(m.shared.title)).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Upload minutes" }),
    ).toHaveCount(uploads ? 1 : 0);
    await expectPage(page, `/minutes/${m.shared.id}`, true);
    await expect(
      page.getByRole("heading", { level: 1, name: m.shared.title }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Accept .*pending item$/ }),
    ).toHaveCount(uploads ? 1 : 0);
    await expect(
      page.getByRole("button", { name: "Remove minutes" }),
    ).toHaveCount(0);
    await page.goto("/minutes/new");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(uploadHeading(page)).toHaveCount(uploads ? 0 : 1);
  },
};

// ---------------------------------------------------------------------------------------
// The generated tests: one per cell of the matrix
// ---------------------------------------------------------------------------------------

const ran = new Set<string>();

for (const row of MATRIX) {
  for (const tier of TIERS) {
    const cell = cellOf(row.id, tier);
    test(`${row.id} / ${tier} (${cell})`, async ({ page }) => {
      ran.add(`${row.id}/${tier}`);
      await CHECKS[row.id]({ page, tier, cell });
    });
  }
}

test("the table lists exactly the rows of ARCHITECTURE.md 5.2, in order, and agrees with permissions.ts", () => {
  expect(MATRIX.map((r) => r.keys)).toEqual(architectureKeys());
  expect(matrixProblems()).toEqual([]);
  expect(Object.keys(CHECKS).sort()).toEqual(MATRIX.map((r) => r.id).sort());
});

test("every cell of the matrix had a test", () => {
  const expected = MATRIX.flatMap((r) => TIERS.map((t) => `${r.id}/${t}`));
  expect(expected).toHaveLength(MATRIX.length * TIERS.length);
  expect([...ran].sort()).toEqual([...expected].sort());
});
