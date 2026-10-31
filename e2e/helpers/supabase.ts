// Test fixtures for end-to-end tests: talks to the local Supabase stack with the service
// role (values from .env.local, which `pnpm dev` writes) to create members, positions and
// invitations directly. Never used by the app.
import { createClient } from "@supabase/supabase-js";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Database } from "../../src/lib/database.types";

export const DEMO_DOMAIN = "demo.sga.test";
export const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

function loadEnv(): Record<string, string> {
  const path = resolve(__dirname, "../../.env.local");
  const values: Record<string, string> = {};
  if (existsSync(path)) {
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const match = /^([A-Z_]+)=(.*)$/.exec(line);
      if (match) values[match[1]] = match[2];
    }
  }
  return values;
}

export function supabaseEnv() {
  const env = loadEnv();
  return {
    url: env.NEXT_PUBLIC_SUPABASE_URL,
    anonKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}

let client: ReturnType<typeof createClient<Database>> | undefined;
export function admin() {
  if (!client) {
    const env = loadEnv();
    client = createClient<Database>(
      env.NEXT_PUBLIC_SUPABASE_URL,
      env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }
  return client;
}

export function unique(prefix: string) {
  return `${prefix}-${randomBytes(4).toString("hex")}`;
}

export const demoEmail = (prefix: string) => `${unique(prefix)}@${DEMO_DOMAIN}`;

export function hashToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

type Tier = Database["public"]["Enums"]["tier"];
type Group = Database["public"]["Enums"]["position_group"];

export async function ensureCommittee(name: string, slug: string) {
  const db = admin();
  const find = () =>
    db.from("committees").select("id").eq("name", name).maybeSingle();
  const existing = await find();
  if (existing.data) return existing.data.id;
  // Parallel workers may race to create it: a unique violation means someone else won.
  await db.from("committees").insert({ name, slug, kind: "standing" });
  const created = await find();
  if (!created.data) throw new Error(`Could not create committee ${name}`);
  return created.data.id;
}

type PositionOptions = {
  group?: Group;
  requiresCommittee?: boolean;
  requiresClassYear?: boolean;
};

export async function ensurePosition(
  name: string,
  tier: Tier,
  options: PositionOptions = {},
) {
  const db = admin();
  const find = () =>
    db.from("positions").select("id").eq("name", name).maybeSingle();
  const existing = await find();
  if (existing.data) return existing.data.id;
  await db.from("positions").insert({
    name,
    tier,
    position_group: options.group ?? "senate_external",
    requires_committee: options.requiresCommittee ?? false,
    requires_class_year: options.requiresClassYear ?? false,
  });
  const created = await find();
  if (!created.data) throw new Error(`Could not create position ${name}`);
  return created.data.id;
}

/** An active member with an Auth user and the given positions, ready to sign in via /dev/sign-in. */
export async function createActiveMember(input: {
  email: string;
  fullName: string;
  positionName: string;
  confirmed?: boolean;
}) {
  const db = admin();
  const { data: user, error } = await db.auth.admin.createUser({
    email: input.email,
    email_confirm: true,
  });
  if (error) throw error;
  const { data: member, error: memberError } = await db
    .from("members")
    .insert({ email: input.email, full_name: input.fullName })
    .select("id")
    .single();
  if (memberError) throw memberError;
  // Activation happens through the service role only, as in the app.
  const { error: activateError } = await db
    .from("members")
    .update({
      user_id: user.user.id,
      status: "active",
      activated_at: new Date().toISOString(),
      profile_confirmed_at:
        input.confirmed === false ? null : new Date().toISOString(),
    })
    .eq("id", member.id);
  if (activateError) throw activateError;

  const { data: position } = await db
    .from("positions")
    .select("id")
    .eq("name", input.positionName)
    .single();
  const { error: positionError } = await db
    .from("member_positions")
    .insert({ member_id: member.id, position_id: position!.id });
  if (positionError) throw positionError;
  return { memberId: member.id, userId: user.user.id };
}

/**
 * A Supabase client signed in as the member (RLS and triggers see them as the actor). The
 * member gets a throwaway password so the test can use password sign-in.
 */
export async function signedInClient(userId: string, email: string) {
  const password = `Pw-${randomBytes(12).toString("hex")}`;
  const { error } = await admin().auth.admin.updateUserById(userId, {
    password,
  });
  if (error) throw error;
  const { url, anonKey } = supabaseEnv();
  const client = createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: signInError } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError) throw signInError;
  return client;
}

/** The local value of CRON_SECRET (written to .env.local by `pnpm env:local`). */
export function cronSecret() {
  return loadEnv().CRON_SECRET;
}

/** An invited member with an open invitation whose link token the test knows. */
export async function createInvitation(input: {
  email: string;
  positionName: string;
  expiresInDays?: number;
  revoked?: boolean;
}) {
  const db = admin();
  const { data: member, error } = await db
    .from("members")
    .insert({ email: input.email })
    .select("id")
    .single();
  if (error) throw error;
  const { data: position } = await db
    .from("positions")
    .select("id")
    .eq("name", input.positionName)
    .single();
  await db
    .from("member_positions")
    .insert({ member_id: member.id, position_id: position!.id });
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(
    Date.now() + (input.expiresInDays ?? 14) * 86_400_000,
  );
  const { error: invitationError } = await db.from("invitations").insert({
    member_id: member.id,
    email: input.email,
    token_hash: hashToken(token),
    expires_at: expires.toISOString(),
  });
  if (invitationError) throw invitationError;
  if (input.revoked) {
    await db
      .from("invitations")
      .update({ revoked_at: new Date().toISOString() })
      .eq("member_id", member.id);
  }
  return { token, memberId: member.id };
}

/** The newest sign-in link Mailpit holds for an address, polling until it arrives. */
export async function latestSignInLink(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const search = await fetch(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    );
    const { messages } = (await search.json()) as {
      messages: { ID: string }[];
    };
    if (messages?.length) {
      const message = await fetch(
        `${MAILPIT_URL}/api/v1/message/${messages[0].ID}`,
      );
      const { HTML } = (await message.json()) as { HTML: string };
      const href = /href="([^"]*\/auth\/confirm[^"]*)"/.exec(HTML)?.[1];
      if (href) return href.replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No sign-in email arrived for ${email}`);
}

export async function mailCount(email: string): Promise<number> {
  const search = await fetch(
    `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
  );
  const { messages } = (await search.json()) as { messages: unknown[] };
  return messages?.length ?? 0;
}
