// Demo users and the dev-only sign-in shortcut (task 1.4).
//
// Seeded demo users (supabase/seed/demo.sql, task 1.5) and the e2e fixtures use emails on
// DEMO_EMAIL_DOMAIN. The shortcut at /dev/sign-in signs in only those, and only when
// APP_ENV is "local". Real members can never be signed in this way.

export const DEMO_EMAIL_DOMAIN = "demo.sga.test";

export function isDemoEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);
}

type EnvRecord = Record<string, string | undefined>;

/** True only when APP_ENV is exactly "local". Unset, misspelled or any other value is closed. */
export function devSignInAllowed(env: EnvRecord): boolean {
  return env.APP_ENV === "local";
}
