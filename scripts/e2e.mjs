// `pnpm test:e2e`: runs the Playwright suite in two steps and fails if either fails.
//   1. project `chromium`: every spec, in parallel.
//   2. project `perf`: only the @perf tests (timing assertions), one worker, nothing else
//      running, so they measure an idle server. See "End-to-end timing tests" in ARCHITECTURE.md.
// Extra arguments (a spec file, --grep, --headed) go to both steps; a step that selects no tests
// passes. The worker count is global in Playwright, hence two invocations.
import { spawnSync } from "node:child_process";

const extra = process.argv.slice(2);

function run(args) {
  const result = spawnSync("pnpm", ["exec", "playwright", "test", ...args], {
    stdio: "inherit",
  });
  return result.status ?? 1;
}

const main = run(["--project=chromium", "--pass-with-no-tests", ...extra]);
if (main !== 0) process.exit(main);
process.exit(
  run([
    "--project=perf",
    "--no-deps",
    "--workers=1",
    "--pass-with-no-tests",
    ...extra,
  ]),
);
