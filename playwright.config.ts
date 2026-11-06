import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.APP_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  // The dev server compiles on demand and shares the machine with the browsers; more workers
  // starve it and turn slow responses into false failures.
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    // Everything runs here, in parallel. Tests tagged @perf run here too, to prove the
    // behaviour, but their timing assertions are off (see e2e/helpers/perf.ts).
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // Only the @perf tests, one at a time, after `chromium` has finished, so timing
    // assertions run against an idle server with every route already compiled.
    // `pnpm test:e2e` runs it with `--workers=1` (the worker count is global, not per project).
    {
      name: "perf",
      use: { ...devices["Desktop Chrome"] },
      grep: /@perf/,
      fullyParallel: false,
      dependencies: ["chromium"],
    },
  ],
  webServer: {
    command: "pnpm dev",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Minutes are read by a stand-in for the AI service (src/server/minutes/fake.ts), and
    // the calls it logs carry a model name the cleanup recognises (e2e/helpers/cleanup.ts).
    // A dev server started without these (reused here) answers "Minutes processing is
    // turned off"; stop it and let Playwright start its own.
    env: {
      MINUTES_FAKE_EXTRACTION: "1",
      MINUTES_MODEL: "e2e-minutes-model",
    },
  },
});
