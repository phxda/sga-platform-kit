import "server-only";
import { cache } from "react";
import type { MemberChoice } from "@/lib/custom-fields/engine";
import { parseAccess, type Access, NO_ACCESS } from "@/lib/permissions";
import { getVerifiedClaims } from "@/lib/supabase/claims";
import { createClient } from "@/lib/supabase/server";

/** The caller's access, read once per request (ARCHITECTURE.md 5.4). */
export const getMyAccess = cache(async (): Promise<Access> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_access");
  // 42501: a signed-out caller. Anything else is an outage, which must not look like "no access".
  if (error && error.code !== "42501")
    throw new Error(`my_access: ${error.message}`);
  return data ? parseAccess(data) : NO_ACCESS;
});

/** The signed-in member's own row, or null when signed out or not an active member. */
export const getCurrentMember = cache(async () => {
  const supabase = await createClient();
  const claims = await getVerifiedClaims(supabase);
  if (!claims) return null;
  const { data, error } = await supabase
    .from("members")
    .select(
      "id, email, full_name, preferred_name, display_name, status, profile_confirmed_at",
    )
    .eq("user_id", claims.sub)
    .maybeSingle();
  if (error) throw new Error(`members: ${error.message}`);
  return data;
});

export type AssignmentLabel = {
  id: string;
  label: string;
  tier: string;
};

function labelFor(row: {
  class_year: number | null;
  positions: { name: string; tier: string } | null;
  committees: { name: string } | null;
}): string {
  const name = (row.positions?.name ?? "").replace(
    "YYYY",
    String(row.class_year ?? ""),
  );
  return row.committees?.name ? `${name}, ${row.committees.name}` : name;
}

/** A member's current positions, labelled ("Class of 2028 Senator", "Committee Chair, Finance"). */
export async function getMemberPositions(
  memberId: string,
): Promise<AssignmentLabel[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("member_positions")
    .select("id, class_year, positions(name, tier), committees(name)")
    .eq("member_id", memberId)
    .is("ended_at", null)
    .throwOnError();
  return (data ?? []).map((row) => ({
    id: row.id,
    label: labelFor(row),
    tier: row.positions?.tier ?? "viewer",
  }));
}

/** Everything the invite form needs: assignable positions and committees. */
export async function getInviteOptions() {
  const supabase = await createClient();
  const [positions, committees] = await Promise.all([
    supabase
      .from("positions")
      .select("id, name, tier, requires_committee, requires_class_year")
      .eq("is_archived", false)
      .order("sort_order")
      .order("name")
      .throwOnError(),
    supabase
      .from("committees")
      .select("id, name")
      .eq("kind", "standing")
      .eq("is_archived", false)
      .order("sort_order")
      .order("name")
      .throwOnError(),
  ]);
  return {
    positions: positions.data ?? [],
    committees: committees.data ?? [],
  };
}

export type InvitationStatus = "pending" | "expired" | "accepted" | "revoked";

export function invitationStatus(row: {
  accepted_at: string | null;
  revoked_at: string | null;
  expires_at: string;
}): InvitationStatus {
  if (row.accepted_at) return "accepted";
  if (row.revoked_at) return "revoked";
  return new Date(row.expires_at) < new Date() ? "expired" : "pending";
}

/** Invitations with their member's positions, newest first (Leadership only, by RLS). */
export async function listInvitations() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("invitations")
    .select(
      "id, email, expires_at, last_sent_at, send_count, accepted_at, revoked_at, created_at, members!member_id(id, full_name, member_positions!member_id(class_year, ended_at, positions(name, tier), committees(name)))",
    )
    .order("created_at", { ascending: false })
    .throwOnError();
  return (data ?? []).map((row) => ({
    id: row.id,
    email: row.email,
    expiresAt: row.expires_at,
    lastSentAt: row.last_sent_at,
    sendCount: row.send_count,
    status: invitationStatus(row),
    positions: (row.members?.member_positions ?? [])
      .filter((mp) => mp.ended_at === null)
      .map(labelFor),
  }));
}

export async function listMembers() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("members")
    .select(
      "id, email, display_name, status, member_positions!member_id(class_year, ended_at, positions(name, tier), committees(name))",
    )
    .neq("status", "invited")
    .order("display_name")
    .throwOnError();
  return (data ?? []).map((row) => ({
    id: row.id,
    email: row.email,
    name: row.display_name,
    status: row.status,
    positions: row.member_positions
      .filter((mp) => mp.ended_at === null)
      .map(labelFor),
  }));
}

/**
 * Every member who has accepted an invitation, by name: active members are the ones a
 * picker offers; deactivated ones stay so stored values (a member custom field, an owner)
 * still show a name. Invited-but-not-accepted members are left out.
 */
export const getMemberDirectory = cache(async (): Promise<MemberChoice[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("members")
    .select("id, display_name, status")
    .neq("status", "invited")
    .order("display_name")
    .throwOnError();
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.display_name,
    active: row.status === "active",
  }));
});
