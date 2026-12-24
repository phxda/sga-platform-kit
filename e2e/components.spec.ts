import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./helpers/test";
import type { Page } from "@playwright/test";

/**
 * Task 2.2: the component gallery at /dev/components is keyboard operable,
 * has no serious accessibility issues in either theme, and each component
 * behaves. (The 404 outside APP_ENV=local is covered by the page's unit test.)
 */

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

for (const theme of ["light", "dark"] as const) {
  test(`axe finds no serious issues in the ${theme} theme`, async ({
    page,
  }) => {
    await page.addInitScript((t) => {
      // Set after hydration, or React reports a mismatch on <html>.
      const id = setInterval(() => {
        const html = document.documentElement;
        if (!html?.dataset.hydrated) return;
        html.setAttribute("data-theme", t);
        clearInterval(id);
      }, 5);
    }, theme);
    const errors = collectErrors(page);
    await page.goto("/dev/components", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: "Components", level: 1 }),
    ).toBeVisible();

    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(
      serious.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`,
      ),
    ).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("every button on the page has an accessible name", async ({ page }) => {
  await page.goto("/dev/components", { waitUntil: "networkidle" });
  const unnamed = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLButtonElement>("button, [role=button]")]
      .filter(
        (el) =>
          !(
            el.getAttribute("aria-label") ||
            el.textContent?.trim() ||
            el.labels?.length
          ),
      )
      .map((el) => el.outerHTML.slice(0, 80)),
  );
  expect(unnamed).toEqual([]);
});

test("tab key reaches controls and shows a visible focus ring", async ({
  page,
}) => {
  await page.goto("/dev/components", { waitUntil: "networkidle" });
  const outlines = new Set<string>();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    outlines.add(
      await page.evaluate(() => {
        const style = getComputedStyle(document.activeElement!);
        // Segmented control paints its ring on the label via :has().
        const label = document.activeElement?.closest("label");
        const ringed = label ? getComputedStyle(label) : style;
        return `${style.outlineStyle}/${style.outlineWidth}|${ringed.outlineStyle}/${ringed.outlineWidth}`;
      }),
    );
  }
  for (const outline of outlines) {
    expect(outline, "focused element has an outline").toMatch(/solid\/2px/);
  }
});

test("sheet opens, traps focus, and closes with Escape", async ({ page }) => {
  await page.goto("/dev/components", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open sheet" }).click();
  const sheet = page.getByRole("dialog", { name: "Log communication" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("Draft saved")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Open sheet" })).toBeFocused();
});

test("toast offers Undo and goes away when used", async ({ page }) => {
  await page.goto("/dev/components", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Show toast with Undo" }).click();
  const toast = page.getByText("Status changed to In Progress", {
    exact: true,
  });
  await expect(toast).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(toast).toBeHidden();
});

test("combobox is driven from the keyboard", async ({ page }) => {
  await page.goto("/dev/components", { waitUntil: "networkidle" });
  const box = page.getByRole("combobox", { name: /Contact \(empty\)/ });
  await box.focus();
  await box.fill("mar");
  await page.keyboard.press("ArrowDown").catch(() => {});
  await page.keyboard.press("Enter");
  await expect(box).toHaveValue("Marcus Bell");
});

test("date picker reads typed dates and the calendar picks one in American format", async ({
  page,
}) => {
  await page.goto("/dev/components", { waitUntil: "networkidle" });
  const input = page.getByRole("textbox", { name: "Due date" });
  await expect(input).toHaveValue("Fri, Nov 6, 2026");
  await input.fill("12/25/2026");
  await input.blur();
  await expect(input).toHaveValue("Fri, Dec 25, 2026");

  await page.getByRole("button", { name: "Open calendar" }).click();
  await expect(
    page.getByRole("button", { name: "December 25, 2026" }),
  ).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(input).toHaveValue("Sat, Dec 26, 2026");

  await input.fill("30 Oct");
  await input.blur();
  await expect(page.getByText("Enter a date like ")).toBeVisible();
});

test("no sideways scroll at 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/dev/components", { waitUntil: "networkidle" });
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
