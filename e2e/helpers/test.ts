// `test` and `expect` for every spec. Identical to Playwright's, except that `page.goto`
// resolves only once React has hydrated the page (the app sets `data-hydrated` on <html>).
// Without this, a click that lands between first paint and hydration is lost, which shows
// up as a flaky "notice not found" or a dialog that never opens on a loaded machine.
import {
  expect,
  test as base,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

function patchPage(page: Page) {
  const goto = page.goto.bind(page);
  page.goto = async (url, options) => {
    const response = await goto(url, options);
    const type = response?.headers()["content-type"] ?? "";
    if (response?.ok() && type.includes("text/html")) {
      // The root is hydrated, and so is every control: React hydrates Suspense boundaries
      // (the page content) after the root, and a control it has not reached yet ignores clicks.
      await page.waitForFunction(() => {
        if (!document.documentElement.dataset.hydrated) return false;
        return [
          ...document.querySelectorAll(
            "button, input:not([type=hidden]), select, textarea, a",
          ),
        ].every((el) =>
          Object.keys(el).some((key) => key.startsWith("__reactProps$")),
        );
      });
    }
    return response;
  };
}

function patchContext(context: BrowserContext) {
  context.pages().forEach(patchPage);
  context.on("page", patchPage);
}

export const test = base.extend<{ browser: Browser }>({
  browser: async ({ browser }, provide) => {
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (options) => {
      const context = await newContext(options);
      patchContext(context);
      return context;
    };
    await provide(browser);
    browser.newContext = newContext;
  },
});

export { expect };
