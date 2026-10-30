// Server-side configuration checks. Pure functions over an env record so they can be tested
// without touching process.env. Every variable is listed in .env.example.

export const APP_ENVS = ["local", "preview", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

export type EmailTransport = "resend" | "console";

type EnvRecord = Record<string, string | undefined>;

export function parseAppEnv(value: string | undefined): AppEnv {
  if (value !== undefined && (APP_ENVS as readonly string[]).includes(value)) {
    return value as AppEnv;
  }
  throw new Error(
    `APP_ENV must be one of ${APP_ENVS.join(", ")}, got "${value ?? ""}".`,
  );
}

// Email goes to Resend when a key is set. Without one, local development writes to the
// console and nothing is sent. A preview or production deployment without a key is an error,
// so a missing key can't silently drop invitations and reminders.
export function emailTransport(env: EnvRecord): EmailTransport {
  const appEnv = parseAppEnv(env.APP_ENV);
  if (env.RESEND_API_KEY) return "resend";
  if (appEnv === "local") return "console";
  throw new Error(`RESEND_API_KEY is required when APP_ENV is "${appEnv}".`);
}
