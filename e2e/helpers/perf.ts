// Timing assertions run only in the `perf` Playwright project (see playwright.config.ts and
// the "End-to-end timing tests" section of ARCHITECTURE.md). Every test that asserts a time is
// tagged `@perf` (`PERF` below) and runs in both projects: in `chromium` alongside the other
// specs, where it proves the behaviour and records the timing without judging it; again in
// `perf`, alone on an otherwise idle server, where the original thresholds are enforced.
import { test } from "@playwright/test";

/** Tag for a test whose timing is asserted; the `perf` project runs only tests with it. */
export const PERF = { tag: "@perf" };

/** True when this test is running in the `perf` project, where timing assertions count. */
export function enforcesTiming() {
  return test.info().project.name === "perf";
}
