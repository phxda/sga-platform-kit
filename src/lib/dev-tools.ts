type EnvRecord = Record<string, string | undefined>;

/** Developer-only pages such as /dev/components exist only when APP_ENV is exactly "local". */
export function devToolsAllowed(env: EnvRecord): boolean {
  return env.APP_ENV === "local";
}
