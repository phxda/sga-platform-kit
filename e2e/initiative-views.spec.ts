import { expect as baseExpect, test } from "./helpers/test";
import type { Locator, Page } from "@playwright/test";
import {
  admin,
  createActiveMember,
  demoEmail,
  unique,
} from "./helpers/supabase";

// Task 3.8, the Initiatives views. Every test signs in as members created here (demo users
// are taken by other specs, and concurrent sign-ins of one user clash). Initiatives and
// custom fields are named "E2E ..." so e2e/helpers/cleanup.ts removes them. Each test reads
// only the initiatives it made, by choosing the "Led by me" scope.
const expect = baseExpect.configure({ timeout: 15_000 });
test.setTimeout(120_000);

async function signIn(page: Page, email: string, next: string) {
  await page.goto(
    `/dev/sign-in?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
}

async function member(who: string, position: string) {
  const email = demoEmail(`e2e-views-${who}`);
  const fullName = `E2E ${who} ${unique("m").slice(2)}`;
  const { memberId } = await createActiveMember({
    email,
    fullName,
    positionName: position,
  });
  return { email, fullName, memberId };
}

async function statusId(label: string) {
  const { data } = await admin()
    .from("initiative_statuses")
    .select("id")
    .eq("label", label)
    .single();
  return data!.id;
}

async function outcomeId(label: string) {
  const { data } = await admin()
    .from("outcomes")
    .select("id")
    .eq("label", label)
    .single();
  return data!.id;
}

/** An initiative inserted directly (the service role is trusted by the abandon guard). */
async function seedInitiative(
  title: string,
  originatorId: string,
  options: {
    leadId?: string | null;
    status?: string;
    targetDate?: string;
    customFields?: Record<string, unknown>;
    closedDaysAgo?: number;
  } = {},
) {
  const db = admin();
  const category = await db
    .from("categories")
    .select("id")
    .eq("label", "Other")
    .single();
  const closed = options.closedDaysAgo !== undefined;
  const status = options.status ?? (closed ? "Completed" : "In Progress");
  const { data } = await db
    .from("initiatives")
    .insert({
      ref: "",
      title,
      description: "Created by an end-to-end test.",
      originating_member_id: originatorId,
      category_id: category.data!.id,
      status_id: await statusId(status),
      target_date: options.targetDate ?? "2035-12-15",
      status_changed_at: new Date().toISOString(),
      last_update_at: new Date().toISOString(),
      custom_fields: (options.customFields ?? {}) as never,
      ...(closed
        ? {
            outcome_id: await outcomeId("Successful"),
            outcome_explanation: `Finished ${title}.`,
          }
        : {}),
    })
    .select("id, ref")
    .single();
  const leadId = options.leadId === undefined ? originatorId : options.leadId;
  if (leadId)
    await db
      .from("initiative_owners")
      .insert({ initiative_id: data!.id, role: "lead", member_id: leadId });
  if (closed) {
    await db
      .from("initiatives")
      .update({
        closed_at: new Date(
          Date.now() - options.closedDaysAgo! * 86_400_000,
        ).toISOString(),
      })
      .eq("id", data!.id);
  }
  return { id: data!.id, ref: data!.ref, title };
}

async function statusOf(id: string) {
  const { data } = await admin()
    .from("initiatives")
    .select("outcome_explanation, initiative_statuses(label), outcomes(label)")
    .eq("id", id)
    .single();
  return {
    status: data?.initiative_statuses?.label,
    outcome: data?.outcomes?.label ?? null,
    explanation: data?.outcome_explanation ?? null,
  };
}

const visible = (page: Page) => page.locator(":visible");
// `visible(page)` only requires the ANCESTOR to be visible, so a test id (which, unlike a role,
// ignores hidden ancestors) can still match React's hidden streamed copy of the page
// (`<div hidden id="S:1">`) for a moment after a load. Look test ids up as `[...]:visible`, or
// inside a named region, which getByRole skips when it is hidden.
const tableCount = (page: Page) =>
  page.getByRole("region", { name: "Table" }).getByTestId("result-count");
const filterBar = (page: Page) =>
  visible(page).getByRole("search", { name: "Filters" });

function column(page: Page, status: string): Locator {
  return page.locator(`[data-testid=kanban-column][data-status="${status}"]`);
}

function card(page: Page, ref: string): Locator {
  return page.locator(`[data-testid=kanban-card][data-ref="${ref}"]`);
}

const liveRegion = (page: Page) => page.locator('[id^="DndLiveRegion"]');

/**
 * Waits until dnd-kit will act on the next key. Two things make it lag behind what the page
 * shows, and a key pressed in that gap is dropped (nothing moves, and the browser scrolls
 * the board instead):
 *  - the keyboard sensor starts listening for keys in a `setTimeout(0)` after pick-up, which
 *    can run after the "where it started" announcement is already readable;
 *  - arrow keys scroll the board smoothly, and a key pressed mid-scroll is worked out from a
 *    position that is still moving.
 * One timer tick (queued after the sensor's own), then a board that has stopped scrolling.
 */
async function settled(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const board = document.querySelector("[data-testid=kanban-board]");
        setTimeout(() => {
          let last = board?.scrollLeft ?? 0;
          let still = 0;
          const frame = () => {
            const now = board?.scrollLeft ?? 0;
            still = now === last ? still + 1 : 0;
            last = now;
            if (still >= 3) resolve();
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        }, 0);
      }),
  );
}

/** Picks a card up from the keyboard (Space on its Move handle) and waits until it is held. */
async function pickUp(page: Page, initiative: { ref: string; title: string }) {
  await page
    .getByRole("button", {
      name: `Move ${initiative.ref}, ${initiative.title}`,
    })
    .focus();
  await page.keyboard.press("Space");
  // Picking up announces the card's own column; arrow keys only count once that has landed.
  await expect(liveRegion(page)).toContainText("where it started");
  await settled(page);
}

/**
 * One column to the right. The announcement names the column the card reached: either
 * "<ref> is over <column>." or "<column>: <why it can't go there>." A screen reader hears
 * the same thing, so this waits for what a person using one would wait for.
 */
async function moveRight(page: Page, column: string) {
  await page.keyboard.press("ArrowRight");
  await expect(liveRegion(page)).toContainText(column);
  await settled(page);
}

/**
 * Picks a card up, takes it across `columns` (the columns it passes, ending with the one it
 * is dropped on) one key at a time, and drops it.
 */
async function keyboardMove(
  page: Page,
  initiative: { ref: string; title: string },
  columns: string[],
) {
  await pickUp(page, initiative);
  for (const column of columns) await moveRight(page, column);
  await page.keyboard.press("Space");
}

test("the table sorts, chooses columns, and keeps its state, and the filters, in the URL", async ({
  page,
}) => {
  const me = await member("table", "Caucus Senator");
  const suffix = unique("t").slice(2);
  const alpha = await seedInitiative(`E2E Alpha ${suffix}`, me.memberId, {
    targetDate: "2035-03-01",
  });
  const beta = await seedInitiative(`E2E Beta ${suffix}`, me.memberId, {
    status: "Requires Attention",
    targetDate: "2035-01-01",
  });
  await seedInitiative(`E2E Gamma ${suffix}`, me.memberId, {
    targetDate: "2035-02-01",
  });

  await signIn(page, me.email, "/initiatives?scope=led");
  const rows = visible(page).getByRole("row");
  await expect(tableCount(page)).toContainText("3");
  await expect(rows.filter({ hasText: `E2E Alpha ${suffix}` })).toBeVisible();

  // Sorting is a URL param.
  await visible(page).getByRole("button", { name: "Target date" }).click();
  await expect(page).toHaveURL(/sort=target(&|$)/);
  await expect(rows.nth(1)).toContainText(`E2E Beta ${suffix}`);
  await visible(page).getByRole("button", { name: "Target date" }).click();
  await expect(page).toHaveURL(/sort=-target/);
  await expect(rows.nth(1)).toContainText(`E2E Alpha ${suffix}`);

  // The column chooser adds a column and the URL remembers it.
  await expect(
    visible(page).getByRole("columnheader", { name: "Outcome" }),
  ).toHaveCount(0);
  await visible(page)
    .getByRole("button", { name: /^Columns/ })
    .click();
  await page.getByRole("checkbox", { name: "Outcome" }).click();
  await expect(page).toHaveURL(/cols=[^&]*outcome/);
  await page.keyboard.press("Escape");
  await expect(
    visible(page).getByRole("columnheader", { name: "Outcome" }),
  ).toBeVisible();

  // A shared filter narrows the table, and the other views keep it.
  await filterBar(page).getByRole("button", { name: "Status" }).click();
  await page.getByRole("checkbox", { name: "Requires Attention" }).click();
  await expect(page).toHaveURL(/status=/);
  await page.keyboard.press("Escape");
  await expect(tableCount(page)).toContainText("1");
  await expect(rows.filter({ hasText: beta.title })).toBeVisible();
  await expect(rows.filter({ hasText: alpha.title })).toHaveCount(0);

  await visible(page).getByRole("link", { name: "Kanban" }).click();
  await expect(page).toHaveURL(/view=kanban/);
  await expect(page).toHaveURL(/status=/);
  await expect(page).toHaveURL(/scope=led/);
  await expect(card(page, beta.ref)).toBeVisible();
  await expect(card(page, alpha.ref)).toHaveCount(0);
  await expect(
    visible(page).getByRole("button", { name: "Status: 1 selected" }),
  ).toBeVisible();

  await visible(page).getByRole("link", { name: "Recently completed" }).click();
  await expect(page).toHaveURL(/view=completed/);
  await expect(page).toHaveURL(/status=/);
  await expect(
    visible(page).getByRole("button", { name: "Status: 1 selected" }),
  ).toBeVisible();

  // Back to the table: sort, columns and filters all survived the round trip, and reload.
  await visible(page).getByRole("link", { name: "Table" }).click();
  await expect(page).not.toHaveURL(/view=/);
  await page.reload();
  await expect(page).toHaveURL(/sort=-target/);
  await expect(
    visible(page).getByRole("columnheader", { name: "Outcome" }),
  ).toBeVisible();
  await expect(tableCount(page)).toContainText("1");
});

test("a custom field is a column and a filter, shared by the views", async ({
  page,
}) => {
  const me = await member("custom", "Caucus Senator");
  const suffix = unique("c").slice(2);
  const key = `e2e_${suffix}`;
  const label = `E2E Season ${suffix}`;
  await admin()
    .from("custom_field_defs")
    .insert({
      entity: "initiative",
      key,
      label,
      field_type: "single_select",
      options: [
        { value: "fall", label: "Fall" },
        { value: "spring", label: "Spring" },
      ],
    });
  const fall = await seedInitiative(`E2E Fall ${suffix}`, me.memberId, {
    customFields: { [key]: "fall" },
  });
  const spring = await seedInitiative(`E2E Spring ${suffix}`, me.memberId, {
    customFields: { [key]: "spring" },
  });

  await signIn(page, me.email, "/initiatives?scope=led");
  await visible(page)
    .getByRole("button", { name: /^Columns/ })
    .click();
  await page.getByRole("checkbox", { name: label }).click();
  await page.keyboard.press("Escape");
  await expect(
    visible(page).getByRole("columnheader", { name: label }),
  ).toBeVisible();
  const rows = visible(page).getByRole("row");
  await expect(rows.filter({ hasText: fall.title })).toContainText("Fall");

  await filterBar(page).getByRole("button", { name: "Custom fields" }).click();
  // Every test's custom field offers Fall and Spring, so pick within this field's group.
  await page
    .getByRole("group", { name: label })
    .getByRole("checkbox", { name: "Spring" })
    .click();
  await expect(page).toHaveURL(new RegExp(`cf\\.${key}=spring`));
  await page.keyboard.press("Escape");
  await expect(tableCount(page)).toContainText("1");
  await expect(rows.filter({ hasText: spring.title })).toBeVisible();

  await visible(page).getByRole("link", { name: "Kanban" }).click();
  await expect(page).toHaveURL(new RegExp(`cf\\.${key}=spring`));
  await expect(card(page, spring.ref)).toBeVisible();
  await expect(card(page, fall.ref)).toHaveCount(0);
});

test("the kanban moves a card from the keyboard, announces it, and Undo puts it back", async ({
  page,
}) => {
  const me = await member("keys", "Caucus Senator");
  const suffix = unique("k").slice(2);
  const item = await seedInitiative(`E2E Keys ${suffix}`, me.memberId);

  await signIn(page, me.email, "/initiatives?view=kanban&scope=led");
  await expect(
    column(page, "In Progress").locator(card(page, item.ref)),
  ).toBeVisible();

  // One column right of In Progress is Requires Attention.
  await keyboardMove(page, item, ["Requires Attention"]);
  await expect(liveRegion(page)).toContainText(
    `Dropped ${item.ref} on Requires Attention`,
  );
  await expect(
    column(page, "Requires Attention").locator(card(page, item.ref)),
  ).toBeVisible();
  await expect
    .poll(async () => (await statusOf(item.id)).status)
    .toBe("Requires Attention");

  // The toast offers Undo.
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(
    column(page, "In Progress").locator(card(page, item.ref)),
  ).toBeVisible();
  await expect
    .poll(async () => (await statusOf(item.id)).status)
    .toBe("In Progress");

  // Escape cancels a pick-up.
  await pickUp(page, item);
  await moveRight(page, "over Requires Attention");
  await page.keyboard.press("Escape");
  await expect(liveRegion(page)).toContainText("Move cancelled");
  expect((await statusOf(item.id)).status).toBe("In Progress");
});

test("dragging with the mouse moves a card, and a card can't be dropped where it already is", async ({
  page,
}) => {
  const me = await member("mouse", "Caucus Senator");
  const suffix = unique("m").slice(2);
  const item = await seedInitiative(`E2E Mouse ${suffix}`, me.memberId);

  await signIn(page, me.email, "/initiatives?view=kanban&scope=led");
  const source = page.getByRole("button", {
    name: `Move ${item.ref}, ${item.title}`,
  });
  // Both columns are on screen without scrolling the board.
  const target = column(page, "Planned");
  await expect(target).toBeVisible();
  const from = (await source.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x - 40, from.y + 40, { steps: 5 });
  await page.mouse.move(to.x + to.width / 2, to.y + 120, { steps: 15 });
  await page.mouse.up();

  await expect(
    column(page, "Planned").locator(card(page, item.ref)),
  ).toBeVisible();
  await expect
    .poll(async () => (await statusOf(item.id)).status)
    .toBe("Planned");

  // Dropping a card on the column it is already in changes nothing.
  const home = column(page, "Planned").locator(card(page, item.ref));
  const box = (await source.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 30, box.y + 60, { steps: 5 });
  await page.mouse.move(box.x + box.width / 2, box.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect(home).toBeVisible();
  expect((await statusOf(item.id)).status).toBe("Planned");
});

test("dropping on Completed asks for an outcome; Abandoned goes through the Abandon flow", async ({
  page,
}) => {
  const me = await member("close", "Caucus Senator");
  const suffix = unique("x").slice(2);
  const finish = await seedInitiative(`E2E Finish ${suffix}`, me.memberId);
  const stop = await seedInitiative(`E2E Stop ${suffix}`, me.memberId);

  await signIn(page, me.email, "/initiatives?view=kanban&scope=led");

  // In Progress -> Completed is three columns right (Requires Attention, On Hold, Completed).
  await keyboardMove(page, finish, [
    "Requires Attention",
    "On Hold",
    "Completed",
  ]);
  const dialog = page.getByRole("dialog", { name: `Complete ${finish.ref}?` });
  await expect(dialog).toBeVisible();
  // Nothing has been saved yet.
  expect((await statusOf(finish.id)).status).toBe("In Progress");
  await dialog.getByRole("button", { name: /^Move to Completed/ }).click();
  await expect(dialog.getByText("Choose an outcome").first()).toBeVisible();
  expect((await statusOf(finish.id)).status).toBe("In Progress");
  await dialog.getByRole("combobox", { name: /Outcome/ }).click();
  await page.getByRole("option", { name: "Successful", exact: true }).click();
  await dialog
    .getByLabel(/Outcome explanation/)
    .fill("Hours extended for finals.");
  await dialog.getByRole("button", { name: /^Move to Completed/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    column(page, "Completed").locator(card(page, finish.ref)),
  ).toBeVisible();
  expect(await statusOf(finish.id)).toEqual({
    status: "Completed",
    outcome: "Successful",
    explanation: "Hours extended for finals.",
  });

  // Abandoned is four columns right of In Progress: it opens Abandon, not a plain move.
  await keyboardMove(page, stop, [
    "Requires Attention",
    "On Hold",
    "Completed",
    "Abandoned / Discontinued",
  ]);
  const abandon = page.getByRole("dialog", { name: `Abandon ${stop.ref}?` });
  await expect(abandon).toBeVisible();
  expect((await statusOf(stop.id)).status).toBe("In Progress");
  await abandon.getByLabel(/Reason/).fill("The venue withdrew.");
  await abandon.getByRole("combobox", { name: /Outcome/ }).click();
  await page
    .getByRole("option", { name: "Useful outcome despite discontinuing" })
    .click();
  await abandon.getByRole("button", { name: "Abandon initiative" }).click();
  await expect(abandon).toHaveCount(0);
  await expect(
    column(page, "Abandoned / Discontinued").locator(card(page, stop.ref)),
  ).toBeVisible();
  expect(await statusOf(stop.id)).toMatchObject({
    status: "Abandoned / Discontinued",
    explanation: "The venue withdrew.",
  });
});

test("the kanban never offers a drop that bypasses the abandon rule", async ({
  page,
}) => {
  const lead = await member("lead", "Caucus Senator");
  const originator = await member("origin", "Caucus Senator");
  const suffix = unique("g").slice(2);
  // The lead did not start it, so the lead may edit it but not abandon it (D7).
  const item = await seedInitiative(
    `E2E Guard ${suffix}`,
    originator.memberId,
    {
      leadId: lead.memberId,
    },
  );

  await signIn(page, lead.email, "/initiatives?view=kanban&scope=led");
  await keyboardMove(page, item, [
    "Requires Attention",
    "On Hold",
    "Completed",
    "Only the person who started it",
  ]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page
      .getByText(`${item.ref} can't move to Abandoned / Discontinued`)
      .first(),
  ).toBeVisible();
  expect((await statusOf(item.id)).status).toBe("In Progress");
  await expect(
    column(page, "In Progress").locator(card(page, item.ref)),
  ).toBeVisible();
});

test("people who can't edit an initiative get no way to move it", async ({
  page,
}) => {
  const owner = await member("owner", "Caucus Senator");
  const viewer = await member("viewer", "SGA Advisor");
  const suffix = unique("v").slice(2);
  const item = await seedInitiative(`E2E ReadOnly ${suffix}`, owner.memberId);

  // A Viewer reads every initiative but moves none.
  await signIn(page, viewer.email, "/initiatives?view=kanban&scope=all");
  await expect(card(page, item.ref)).toBeVisible();
  await expect(
    page.getByRole("button", { name: `Move ${item.ref}, ${item.title}` }),
  ).toHaveCount(0);
});

test("scopes follow the role, and Recently completed shows everyone's, newest first", async ({
  page,
}) => {
  const senator = await member("scope", "Caucus Senator");
  const other = await member("other", "Caucus Senator");
  const suffix = unique("s").slice(2);
  const older = await seedInitiative(`E2E Older ${suffix}`, other.memberId, {
    closedDaysAgo: 6,
  });
  const newer = await seedInitiative(`E2E Newer ${suffix}`, other.memberId, {
    closedDaysAgo: 1,
  });
  const mine = await seedInitiative(`E2E Mine ${suffix}`, senator.memberId);

  await signIn(page, senator.email, "/initiatives");
  // A Senator switches between two scopes and starts on "Involving me".
  const scopes = visible(page).getByRole("radiogroup", {
    name: "Show initiatives",
  });
  await expect(scopes.getByRole("radio")).toHaveCount(2);
  await expect(
    scopes.getByRole("radio", { name: "Involving me" }),
  ).toBeChecked();
  await expect(
    visible(page).getByRole("row").filter({ hasText: mine.title }),
  ).toBeVisible();
  await expect(
    visible(page).getByRole("row").filter({ hasText: newer.title }),
  ).toHaveCount(0);

  await visible(page).getByRole("link", { name: "Recently completed" }).click();
  await expect(page).toHaveURL(/view=completed/);
  const rows = page.locator('[data-testid="completed-row"]:visible');
  const newerRow = rows.filter({ hasText: newer.title });
  await expect(newerRow).toContainText("Successful");
  await expect(newerRow).toContainText(`Finished ${newer.title}`);
  const texts = await rows.allInnerTexts();
  const at = (title: string) => texts.findIndex((t) => t.includes(title));
  expect(at(newer.title)).toBeGreaterThanOrEqual(0);
  expect(at(newer.title)).toBeLessThan(at(older.title));
  // The initiative that is still open is not here.
  expect(at(mine.title)).toBe(-1);

  // Leadership additionally sees every initiative, and starts there.
  const boss = await member("boss", "President");
  await signIn(page, boss.email, "/initiatives");
  const bossScopes = visible(page).getByRole("radiogroup", {
    name: "Show initiatives",
  });
  await expect(
    bossScopes.getByRole("radio", { name: "All initiatives" }),
  ).toBeChecked();
  await expect(
    bossScopes.getByRole("radio", { name: "Led by me" }),
  ).toBeVisible();
});

test("phones get a grouped list instead of columns, and no view scrolls sideways", async ({
  page,
}) => {
  const me = await member("phone", "Caucus Senator");
  const suffix = unique("p").slice(2);
  const a = await seedInitiative(`E2E Phone A ${suffix}`, me.memberId);
  const b = await seedInitiative(`E2E Phone B ${suffix}`, me.memberId, {
    status: "Planned",
  });
  await seedInitiative(`E2E Phone C ${suffix}`, me.memberId, {
    closedDaysAgo: 2,
  });
  await page.setViewportSize({ width: 375, height: 812 });

  const noSidewaysScroll = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );

  await signIn(page, me.email, "/initiatives?view=kanban&scope=led");
  const grouped = page.getByTestId("kanban-grouped");
  await expect(grouped).toBeVisible();
  await expect(page.getByTestId("kanban-board")).toBeHidden();
  await expect(
    grouped.getByRole("region", { name: "In Progress" }),
  ).toContainText(a.title);
  await expect(grouped.getByRole("region", { name: "Planned" })).toContainText(
    b.title,
  );
  // No drag handles on a phone: the list is for reading and opening.
  await expect(
    page.getByRole("button", { name: /^Move INI-/ }).first(),
  ).toBeHidden();
  expect(await noSidewaysScroll()).toBeLessThanOrEqual(0);

  for (const view of ["table", "completed"]) {
    await page.goto(`/initiatives?scope=led&view=${view}`);
    await expect(
      visible(page).getByRole("heading", { level: 1 }),
    ).toBeVisible();
    expect(await noSidewaysScroll(), `${view} view`).toBeLessThanOrEqual(0);
  }
  // The filter bar wraps instead of scrolling.
  await page.goto("/initiatives?scope=led");
  await filterBar(page).getByRole("button", { name: "Committee" }).click();
  expect(await noSidewaysScroll()).toBeLessThanOrEqual(0);
});
