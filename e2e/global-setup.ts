import { cleanupE2eData, cleanupE2eStorage } from "./helpers/cleanup";

const BASE = process.env.APP_URL ?? "http://localhost:3000";

// The dev server compiles a route the first time it is requested, which takes seconds and
// starves parallel workers of CPU. Request every route once, in turn, before the tests start,
// so compile time is not spent inside a test's few-second expectations.
const ROUTES = [
  "/sign-in",
  "/welcome",
  "/invite/warm-up",
  "/account",
  "/my-work",
  "/",
  "/initiatives",
  "/initiatives/new",
  "/initiatives/INI-0000/edit",
  "/initiatives/INI-0000",
  "/communications",
  "/communications?q=warm-up",
  "/communications/COM-0000",
  "/finance",
  "/finance/FIN-0000",
  "/committees",
  "/committees/00000000-0000-0000-0000-000000000000",
  "/members",
  "/members/00000000-0000-0000-0000-000000000000",
  "/contacts",
  "/contacts?view=organizations",
  "/contacts/new",
  "/contacts/CON-0000/edit",
  "/contacts/CON-0000",
  "/departments/new",
  "/departments/DEP-0000/edit",
  "/departments/DEP-0000",
  "/decisions",
  "/decisions?q=warm-up",
  "/decisions/new",
  "/decisions/DEC-0000/edit",
  "/decisions/DEC-0000",
  "/calendar",
  "/reports",
  "/reports?report=senator",
  "/reports?report=committee",
  "/reports/builder",
  "/reports/builder/00000000-0000-0000-0000-000000000000",
  "/report-records",
  "/settings",
  "/settings/members",
  "/api/search?q=warm-up",
  "/api/jobs/email",
  "/api/calendar/warm-up",
  "/api/jobs/reminders",
  "/dev/sign-in",
  "/dev/components",
  "/dev/custom-fields",
  "/prototypes/dashboard",
  "/prototypes/initiative",
  "/prototypes/quick-log",
];

async function warmRoutes() {
  for (const route of ROUTES) {
    try {
      await fetch(`${BASE}${route}`, { redirect: "manual" });
    } catch {
      // Warm-up only: a failure here must never fail the run.
    }
  }
}

// Clean before (a previous run may have been interrupted) and after every run.
export default async function globalSetup() {
  await cleanupE2eStorage();
  cleanupE2eData();
  await warmRoutes();
  return async () => {
    await cleanupE2eStorage();
    cleanupE2eData();
  };
}
