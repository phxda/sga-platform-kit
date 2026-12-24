import "server-only";
import { createClient } from "@/lib/supabase/server";

type PositionRow = {
  class_year: number | null;
  positions: { name: string; tier: string } | null;
  committees: { id: string; name: string } | null;
};

function positionName(row: PositionRow): string {
  return (row.positions?.name ?? "").replace(
    "YYYY",
    String(row.class_year ?? ""),
  );
}

/** Committees for the committees index. */
export async function listCommittees() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("committees")
    .select("id, name, kind, description")
    .eq("is_archived", false)
    .order("sort_order")
    .order("name")
    .throwOnError();
  return data ?? [];
}

/** One committee with its active members; Chair and Vice Chair are marked. */
export async function getCommitteePage(id: string) {
  const supabase = await createClient();
  const { data: committee } = await supabase
    .from("committees")
    .select("id, name, kind, description")
    .eq("id", id)
    .maybeSingle()
    .throwOnError();
  if (!committee) return null;

  // Current positions only (is_current), with the committee a position gives (the assignment's,
  // or the position's own for Executive-group positions), and only active members.
  const [pos, mem] = await Promise.all([
    supabase
      .from("member_position_details")
      .select(
        "member_id, committee_role, members!member_id(id, display_name, status)",
      )
      .eq("committee_id", id)
      .eq("is_current", true)
      .throwOnError(),
    supabase
      .from("committee_memberships")
      .select("member_id, members!member_id(id, display_name, status)")
      .eq("committee_id", id)
      .is("left_at", null)
      .throwOnError(),
  ]);

  const byId = new Map<
    string,
    { id: string; name: string; role: "chair" | "vice_chair" | null }
  >();
  for (const row of pos.data ?? []) {
    if (!row.member_id || row.members?.status !== "active") continue;
    const role = row.committee_role ?? null;
    const prev = byId.get(row.member_id);
    byId.set(row.member_id, {
      id: row.member_id,
      name: row.members.display_name,
      role: prev?.role === "chair" ? "chair" : (role ?? prev?.role ?? null),
    });
  }
  for (const row of mem.data ?? []) {
    if (row.members?.status !== "active" || byId.has(row.member_id)) continue;
    byId.set(row.member_id, {
      id: row.member_id,
      name: row.members.display_name,
      role: null,
    });
  }
  const rank = { chair: 0, vice_chair: 1 } as const;
  const members = [...byId.values()].sort(
    (a, b) =>
      (a.role ? rank[a.role] : 2) - (b.role ? rank[b.role] : 2) ||
      a.name.localeCompare(b.name),
  );
  return { committee, members };
}

/** A member's profile: current positions, liaison roles, initiatives led and supported. */
export async function getMemberProfile(id: string) {
  const supabase = await createClient();
  const { data: member } = await supabase
    .from("members")
    .select("id, display_name, email, status")
    .eq("id", id)
    .maybeSingle()
    .throwOnError();
  if (!member || member.status !== "active") return null;

  const [pos, liaison, owned] = await Promise.all([
    supabase
      .from("member_positions")
      .select("class_year, positions(name, tier), committees(id, name)")
      .eq("member_id", id)
      .is("ended_at", null)
      .throwOnError(),
    supabase
      .from("relationship_owners")
      .select(
        "id, role_label, departments(id, ref, name), contacts(id, ref, full_name)",
      )
      .eq("member_id", id)
      .is("ended_at", null)
      .throwOnError(),
    supabase
      .from("initiative_owners")
      .select("id, role, initiatives(id, ref, title)")
      .eq("member_id", id)
      .throwOnError(),
  ]);

  const owners = owned.data ?? [];
  const pick = (role: "lead" | "supporter") =>
    owners
      .filter((o) => o.role === role && o.initiatives)
      .map((o) => o.initiatives!)
      .sort((a, b) => a.ref.localeCompare(b.ref));

  return {
    member,
    positions: ((pos.data ?? []) as PositionRow[]).map((p) => ({
      name: positionName(p),
      committee: p.committees,
    })),
    liaisons: (liaison.data ?? []).map((r) => ({
      id: r.id,
      role: r.role_label,
      target: r.departments
        ? `${r.departments.ref} ${r.departments.name}`
        : r.contacts
          ? `${r.contacts.ref} ${r.contacts.full_name}`
          : r.role_label,
    })),
    led: pick("lead"),
    supported: pick("supporter"),
  };
}

/** Active members, for ids the pages can be enumerated from. */
export async function listActiveMemberIds() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("members")
    .select("id, display_name")
    .eq("status", "active")
    .order("display_name")
    .throwOnError();
  return data ?? [];
}
