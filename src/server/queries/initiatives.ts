import "server-only";
import { cache } from "react";
import type { Assignee } from "@/components/ui/combobox";
import { valuesOf, type CustomFieldValues } from "@/lib/custom-fields/types";
import { ownerKey, type OwnerRef } from "@/lib/schemas/initiative";
import type { StatusKind } from "@/lib/status-kinds";
import { createClient } from "@/lib/supabase/server";
import { getConfigList } from "@/server/queries/config-lists";
import { getMemberDirectory } from "@/server/queries/members";

// Reads for the initiative form and the pages that link to it (task 3.6). Task 3.7 adds the
// full initiative page; `getInitiativeRecord` is the smallest read both can share.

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
        "id, ref, title, description, originating_member_id, category_id, status_id, start_date, target_date, notes, outcome_id, outcome_explanation, custom_fields, closed_at, initiative_owners(role, member_id, committee_id)",
      )
      .eq("ref", ref)
      .maybeSingle();
    if (!data) return null;
    const { data: scopes } = await supabase
      .from("initiative_committees")
      .select("committee_id")
      .eq("initiative_id", data.id);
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
        .order("name"),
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
