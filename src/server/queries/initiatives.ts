import "server-only";
import { cache } from "react";
import type { Assignee } from "@/components/ui/combobox";
import type { AuditEntry } from "@/lib/changelog";
import { valuesOf, type CustomFieldValues } from "@/lib/custom-fields/types";
import { ownerKey, type OwnerRef } from "@/lib/schemas/initiative";
import type { StatusKind } from "@/lib/status-kinds";
import { createClient } from "@/lib/supabase/server";
import { getConfigList } from "@/server/queries/config-lists";
import { getMemberDirectory } from "@/server/queries/members";

// Reads for the initiative form (task 3.6) and the initiative page (task 3.7).
// `getInitiativeRecord` is the one read of the initiative row both share.

export type InitiativeRecord = {
  id: string;
  ref: string;
  title: string;
  description: string;
  originatingMemberId: string;
  categoryId: string;
  statusId: string;
  startDate: string | null;
  targetDate: string;
  notes: string | null;
  outcomeId: string | null;
  outcomeExplanation: string | null;
  customFields: CustomFieldValues;
  progressSummary: string | null;
  lessonsLearned: string | null;
  handoffNotes: string | null;
  createdAt: string;
  lastUpdateAt: string;
  closedAt: string | null;
  owners: (OwnerRef & { role: "lead" | "supporter" })[];
  /** `initiative_committees`: the category's committee plus committee owners. */
  committeeIds: string[];
};

/** One initiative by its readable ID (INI-0042), or null when missing or not visible. */
export const getInitiativeRecord = cache(
  async (ref: string): Promise<InitiativeRecord | null> => {
    const supabase = await createClient();
    const { data } = await supabase
      .from("initiatives")
      .select(
        "id, ref, title, description, originating_member_id, category_id, status_id, start_date, target_date, notes, outcome_id, outcome_explanation, custom_fields, progress_summary, lessons_learned, handoff_notes, created_at, last_update_at, closed_at, initiative_owners(role, member_id, committee_id)",
      )
      .eq("ref", ref)
      .maybeSingle()
      .throwOnError();
    if (!data) return null;
    const { data: scopes } = await supabase
      .from("initiative_committees")
      .select("committee_id")
      .eq("initiative_id", data.id)
      .throwOnError();
    const owners: InitiativeRecord["owners"] = [];
    for (const o of data.initiative_owners ?? []) {
      if (o.member_id)
        owners.push({ kind: "member", id: o.member_id, role: o.role });
      else if (o.committee_id)
        owners.push({ kind: "committee", id: o.committee_id, role: o.role });
    }
    return {
      id: data.id,
      ref: data.ref,
      title: data.title,
      description: data.description,
      originatingMemberId: data.originating_member_id,
      categoryId: data.category_id,
      statusId: data.status_id,
      startDate: data.start_date,
      targetDate: data.target_date,
      notes: data.notes,
      outcomeId: data.outcome_id,
      outcomeExplanation: data.outcome_explanation,
      customFields: valuesOf(data.custom_fields),
      progressSummary: data.progress_summary,
      lessonsLearned: data.lessons_learned,
      handoffNotes: data.handoff_notes,
      createdAt: data.created_at,
      lastUpdateAt: data.last_update_at,
      closedAt: data.closed_at,
      owners,
      committeeIds: [
        ...new Set(
          (scopes ?? []).flatMap((s) =>
            s.committee_id ? [s.committee_id] : [],
          ),
        ),
      ],
    };
  },
);

export type InitiativeFormOptions = {
  statuses: {
    id: string;
    label: string;
    kind: StatusKind;
    isDefault: boolean;
  }[];
  outcomes: { id: string; label: string }[];
  categories: { id: string; label: string; committeeId: string | null }[];
  /** Members and committees a lead or supporter can be; values are `member:<id>` / `committee:<id>`. */
  assignees: Assignee[];
};

/**
 * Everything the form needs. Archived list entries are left out unless the record already
 * uses them (so editing never loses a stored value); deactivated members are left out
 * unless they already own the record.
 */
export async function getInitiativeFormOptions(
  record?: Pick<
    InitiativeRecord,
    "statusId" | "categoryId" | "outcomeId" | "owners"
  > | null,
): Promise<InitiativeFormOptions> {
  const supabase = await createClient();
  const [statuses, outcomes, categories, members, committees] =
    await Promise.all([
      getConfigList("initiative_statuses", true),
      getConfigList("outcomes", true),
      getConfigList("categories", true),
      getMemberDirectory(),
      supabase
        .from("committees")
        .select("id, name, is_archived")
        .order("sort_order")
        .order("name")
        .throwOnError(),
    ]);
  const owned = new Set((record?.owners ?? []).map(ownerKey));
  return {
    statuses: statuses
      .filter((s) => !s.isArchived || s.id === record?.statusId)
      .map((s) => ({
        id: s.id,
        label: s.label,
        kind: s.kind as StatusKind,
        isDefault: s.isDefault,
      })),
    outcomes: outcomes
      .filter((o) => !o.isArchived || o.id === record?.outcomeId)
      .map((o) => ({ id: o.id, label: o.label })),
    categories: categories
      .filter((c) => !c.isArchived || c.id === record?.categoryId)
      .map((c) => ({ id: c.id, label: c.label, committeeId: c.committeeId })),
    assignees: [
      ...members
        .filter(
          (m) => m.active || owned.has(ownerKey({ kind: "member", id: m.id })),
        )
        .map((m): Assignee => ({
          kind: "member",
          id: ownerKey({ kind: "member", id: m.id }),
          name: m.name,
        })),
      ...(committees.data ?? [])
        .filter(
          (c) =>
            !c.is_archived ||
            owned.has(ownerKey({ kind: "committee", id: c.id })),
        )
        .map((c): Assignee => ({
          kind: "committee",
          id: ownerKey({ kind: "committee", id: c.id }),
          name: c.name,
        })),
    ],
  };
}

// ---------------------------------------------------------------------------------------
// The initiative page (task 3.7)
// ---------------------------------------------------------------------------------------

export type ProgressUpdateItem = {
  id: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
  authorName: string | null;
  /** The status this update moved the initiative to, when it changed it. */
  statusId: string | null;
};

/** Progress updates, oldest first (the most recent 200 are fetched). */
export async function listProgressUpdates(
  initiativeId: string,
): Promise<ProgressUpdateItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("progress_updates")
    .select(
      "id, body, created_at, edited_at, status_id, author:members!progress_updates_author_id_fkey(display_name)",
    )
    .eq("initiative_id", initiativeId)
    .order("created_at", { ascending: false })
    .limit(200)
    .throwOnError();
  return (data ?? []).reverse().map((r) => ({
    id: r.id,
    body: r.body,
    createdAt: r.created_at,
    editedAt: r.edited_at,
    authorName: r.author?.display_name ?? null,
    statusId: r.status_id,
  }));
}

export type BlockerItem = {
  id: string;
  description: string;
  supportNeeded: string | null;
  needsLeadershipAttention: boolean;
  raisedAt: string;
  raisedByName: string | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
  resolutionNote: string | null;
};

/** Blockers and support needed: open ones first, then resolved, newest first within each. */
export async function listBlockers(
  initiativeId: string,
): Promise<BlockerItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("blockers")
    .select(
      "id, description, support_needed, needs_leadership_attention, raised_at, resolved_at, resolution_note, raiser:members!blockers_raised_by_fkey(display_name), resolver:members!blockers_resolved_by_fkey(display_name)",
    )
    .eq("initiative_id", initiativeId)
    .order("raised_at", { ascending: false })
    .throwOnError();
  const rows = (data ?? []).map((r) => ({
    id: r.id,
    description: r.description,
    supportNeeded: r.support_needed,
    needsLeadershipAttention: r.needs_leadership_attention,
    raisedAt: r.raised_at,
    raisedByName: r.raiser?.display_name ?? null,
    resolvedAt: r.resolved_at,
    resolvedByName: r.resolver?.display_name ?? null,
    resolutionNote: r.resolution_note,
  }));
  return [
    ...rows.filter((b) => !b.resolvedAt),
    ...rows.filter((b) => b.resolvedAt),
  ];
}

/** The initiative's audit rows (its changelog), oldest first (the most recent 500 are fetched). */
export async function listInitiativeAudit(
  initiativeId: string,
): Promise<AuditEntry[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("audit_log")
    .select(
      "id, occurred_at, table_name, row_id, action, field, old_value, new_value, old_display, new_display, actor:members!audit_log_actor_id_fkey(display_name)",
    )
    .eq("entity_type", "initiative")
    .eq("entity_id", initiativeId)
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(500)
    .throwOnError();
  return (data ?? []).reverse().map((r) => ({
    id: r.id,
    occurredAt: r.occurred_at,
    actorName: r.actor?.display_name ?? null,
    tableName: r.table_name,
    rowId: r.row_id,
    action: r.action,
    field: r.field,
    oldValue: r.old_value,
    newValue: r.new_value,
    oldDisplay: r.old_display,
    newDisplay: r.new_display,
  }));
}

/** D6: days without a progress update before an initiative's update is overdue. */
export async function getOverdueUpdateDays(): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("settings")
    .select("overdue_update_days")
    .maybeSingle()
    .throwOnError();
  return data?.overdue_update_days ?? 14;
}
