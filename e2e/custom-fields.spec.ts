import { expect, test } from "./helpers/test";
import type { Page } from "@playwright/test";

/**
 * Task 3.1 "Done when": a field definition added through the server API (the
 * createCustomField Server Action) appears in the initiative form, the initiative page,
 * the table's column picker and the filters, with no deploy: the same running server,
 * the next request. The surfaces are the shared engine components, hosted at
 * /dev/custom-fields until 3.6 to 3.8 build the real initiative screens on them.
 * Fields labelled "E2E ..." are removed by e2e/helpers/cleanup.ts.
 */

const region = (page: Page, name: string) => page.getByRole("region", { name });

test("a custom field added through the server API appears on every initiative surface", async ({
  page,
}) => {
  const label = `E2E Funding ${Date.now().toString(36)}`;
  const key = label.toLowerCase().replace(/[^a-z0-9]+/g, "_");

  // Leadership administers fields (D3). seed.pots is used by no other spec.
  const response = await page.goto(
    "/dev/sign-in?email=seed.pots@demo.sga.test&next=/dev/custom-fields",
  );
  expect(response?.ok()).toBe(true);
  await expect(
    page.getByRole("heading", { level: 1, name: "Custom fields" }),
  ).toBeVisible();
  await expect(page.getByLabel(label)).toHaveCount(0);

  // Add a single-select field through the Server Action.
  const add = region(page, "Add a field");
  await add.getByLabel("Field name").fill(label);
  await add.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: "Single select" }).click();
  await add.getByLabel("Options").fill("Student fees, Grant");
  await add.getByRole("button", { name: "Add field" }).click();
  await expect(add.getByRole("status")).toContainText(`key ${key}`);

  // A fresh request to the same running server: no rebuild, no restart.
  await page.reload();

  // 1. Initiative form: an input for the new field.
  const form = region(page, "Initiative form");
  await expect(form.getByRole("combobox", { name: label })).toBeVisible();

  // 2. Initiative page: the field, not yet set.
  const detail = region(page, "Initiative page");
  await expect(detail.locator("dt", { hasText: label })).toBeVisible();
  await expect(
    detail.locator("dt", { hasText: label }).locator("+ dd"),
  ).toHaveText("Not set");

  // 3. Table column picker: a choice for the new field, and its column.
  const table = region(page, "Initiatives table");
  await expect(table.getByRole("columnheader", { name: label })).toBeVisible();
  await table.getByRole("button", { name: /^Columns/ }).click();
  const customGroup = page.getByRole("group", { name: "Custom fields" });
  await expect(
    customGroup.getByRole("checkbox", { name: label }),
  ).toBeVisible();
  await customGroup.getByRole("checkbox", { name: label }).click();
  await expect(table.getByRole("columnheader", { name: label })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // 4. Filters: the field's options as an "any of" filter.
  const filters = region(page, "Filters");
  const filter = filters.getByRole("group", { name: label });
  await expect(filter.getByRole("checkbox", { name: "Grant" })).toBeVisible();

  // The surfaces are live, not just listed: set a value in the form, see it on the
  // page, and filter the table by it.
  await form.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: "Grant" }).click();
  await form.getByRole("button", { name: /Save custom fields/ }).click();
  await expect(
    page.getByText("Custom fields saved", { exact: true }),
  ).toBeVisible({
    timeout: 15_000,
  });
  await page.reload();
  await expect(
    region(page, "Initiative page")
      .locator("dt", { hasText: label })
      .locator("+ dd"),
  ).toHaveText("Grant");

  const recordRef = await region(page, "Initiative form")
    .getByText(/^INI-\d+$/)
    .textContent();
  await region(page, "Filters")
    .getByRole("group", { name: label })
    .getByRole("checkbox", { name: "Grant" })
    .click();
  await expect(page).toHaveURL(new RegExp(`cf\\.${key}=grant`));
  const rows = region(page, "Initiatives table").locator("tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(recordRef ?? "INI-");
});
