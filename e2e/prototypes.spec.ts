import { expect, test } from "./helpers/test";
import type { Page } from "@playwright/test";

/**
 * Task 2.1: the three design prototypes render without console errors at
 * 1440px and 375px wide, in both themes, and never scroll sideways.
 */

const PAGES = [
  { path: "/prototypes/dashboard", heading: "Home Dashboard" },
  {
    path: "/prototypes/initiative",
    heading: "Extend Brody Learning Commons hours during finals",
  },
  { path: "/prototypes/quick-log", heading: "Log communication" },
] as const;

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
] as const;

const THEMES = ["light", "dark"] as const;

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function canvasColor(page: Page) {
  return page.evaluate(
    () => getComputedStyle(document.documentElement).backgroundColor,
  );
}

for (const { path, heading } of PAGES) {
  for (const viewport of WIDTHS) {
    for (const theme of THEMES) {
      test(`${path} at ${viewport.width}px, ${theme} theme`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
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

        await page.goto(path, { waitUntil: "networkidle" });
        await expect(
          page.getByRole("heading", { name: heading, exact: true }),
        ).toBeVisible();

        // The design is themed, not just the browser chrome.
        expect(await canvasColor(page)).toBe(
          theme === "light" ? "rgb(246, 245, 242)" : "rgb(11, 19, 34)",
        );

        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(0);

        expect(errors).toEqual([]);
      });
    }
  }
}

test("the review bar forces a theme over the system setting", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/prototypes/dashboard", { waitUntil: "networkidle" });

  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect.poll(() => canvasColor(page)).toBe("rgb(11, 19, 34)");

  // The choice carries over to the other prototypes.
  await page.goto("/prototypes/initiative", { waitUntil: "networkidle" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByRole("radio", { name: "System" }).click();
  await expect.poll(() => canvasColor(page)).toBe("rgb(246, 245, 242)");
  expect(errors).toEqual([]);
});

test("every status kind shows a glyph and a label on the dashboard", async ({
  page,
}) => {
  await page.goto("/prototypes/dashboard", { waitUntil: "networkidle" });
  const chart = page.getByRole("region", { name: "By status" });
  for (const kind of [
    "proposed",
    "planned",
    "active",
    "attention",
    "paused",
    "done",
    "discontinued",
  ]) {
    await expect(chart.locator(`svg[data-glyph="${kind}"]`)).toHaveCount(1);
  }
  await expect(chart.getByText("Requires Attention")).toBeVisible();
});
