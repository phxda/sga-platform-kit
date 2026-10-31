#!/usr/bin/env node
// Writes the local Supabase connection values into .env.local.
//
// Run after `supabase start` (pnpm env:local, also run by pnpm dev). It refreshes
// only the keys it owns and keeps every other value already in .env.local, so
// secrets such as RESEND_API_KEY are never touched. If the local stack is not
// running, it warns and exits 0 so that `pnpm dev` still starts.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const envPath = resolve(root, ".env.local");

// Values derived from `supabase status -o env`. Newer CLI versions name the keys
// PUBLISHABLE_KEY and SECRET_KEY, so both spellings are accepted.
const DEFAULTS = {
  APP_URL: "http://localhost:3000",
  APP_ENV: "local",
  // Local only: lets the end-to-end tests call /api/jobs/* the way pg_cron does.
  CRON_SECRET: "local-cron-secret",
};

function readSupabaseStatus() {
  let output;
  try {
    output = execFileSync("supabase", ["status", "-o", "env"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    return null;
  }
  const values = {};
  for (const line of output.split("\n")) {
    const match = /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim());
    if (match) values[match[1]] = match[2];
  }
  return values;
}

function parseEnvFile(path) {
  if (!existsSync(path)) return new Map();
  const entries = new Map();
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = /^([A-Z_]+)=(.*)$/.exec(line);
    if (match) entries.set(match[1], match[2]);
  }
  return entries;
}

const status = readSupabaseStatus();
if (!status || !status.API_URL) {
  console.warn(
    "[env:local] Local Supabase is not running, so .env.local was not updated. Run `supabase start`, then `pnpm env:local`.",
  );
  process.exit(0);
}

const existing = parseEnvFile(envPath);
const owned = {
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY ?? status.PUBLISHABLE_KEY,
  SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY ?? status.SECRET_KEY,
};

for (const [key, value] of Object.entries(owned)) {
  if (!value) {
    console.warn(`[env:local] Supabase did not report a value for ${key}.`);
    continue;
  }
  existing.set(key, value);
}
for (const [key, value] of Object.entries(DEFAULTS)) {
  if (!existing.has(key)) existing.set(key, value);
}

const body = [...existing].map(([key, value]) => `${key}=${value}`).join("\n");
writeFileSync(
  envPath,
  `# Written by scripts/write-local-env.mjs. Local development only.\n${body}\n`,
);
console.log(`[env:local] Wrote ${envPath}`);
