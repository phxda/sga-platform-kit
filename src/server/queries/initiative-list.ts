import "server-only";
import { cache } from "react";
import type { CustomFieldFilters } from "@/lib/custom-fields/filters";
import { valuesOf, type CustomFieldValues } from "@/lib/custom-fields/types";
import { filtersToJson, type Filters } from "@/lib/filters";
import type { Scope } from "@/lib/initiative-views";
import type { MetricLink } from "@/lib/metric-links";
import {
  canAbandonInitiative,
  canEditInitiative,
  type Access,
} from "@/lib/permissions";
import type { StatusKind } from "@/lib/status-kinds";
import { createClient } from "@/lib/supabase/server";
import { getConfigList } from "@/server/queries/config-lists";
import { getMemberDirectory } from "@/server/queries/members";

// Reads for the Initiatives tab (task 3.8): the Table, Kanban and Recently Completed views.
// All three call public.filter_initiatives, the SQL form of the shared filter contract
// (ARCHITECTURE.md 7), so a filter means the same thing in each. Reads run under the user's
// session; row security decides what is visible at all.

/** The most rows a view loads. Views say so when there are more. */
export const LIST_LIMIT = 500;

export type InitiativeListRow = {
  id: string;
  ref: string;
  title: string;
  statusId: string;
  category: string;
  leads: string[];
  supporters: string[];
  originator: string;
  startDate: string | null;
  targetDate: string;
  createdAt: string;
  lastUpdateAt: string;
  closedAt: string | null;
  outcomeId: string | null;
  outcome: string | null;
  outcomeExplanation: string | null;
  progressSummary: string | null;
  customFields: CustomFieldValues;
  /** Whether this person may change its status (mirrors can_edit_initiative). */
  canEdit: boolean;
  /** Whether this person may abandon or reopen it (mirrors can_abandon_initiative). */
  canAbandon: boolean;
};

export type InitiativeStatusOption = {
  id: string;
  label: string;
  kind: StatusKind;
  isArchived: boolean;
};

export type InitiativeListOptions = {
  statuses: InitiativeStatusOption[];
  outcomes: { id: string; label: string }[];
  committees: { id: string; name: string }[];
  members: { id: string; name: string }[];
  departments: { id: string; name: string }[];
  contacts: { id: string; name: string }[];
  /** The status Abandon moves an initiative to (the first discontinued one), if any. */
  abandonStatusId: string | null;
};

/** Everything the filter bar and the views need besides the rows. */
export const getInitiativeListOptions = cache(
  async (): Promise<InitiativeListOptions> => {
    const supabase = await createClient();
    const [statuses, outcomes, members, committees, departments, contacts] =
      await Promise.all([
        getConfigList("initiative_statuses", true),
        getConfigList("outcomes"),
        getMemberDirectory(),
        supabase
          .from("committees")
          .select("id, name")
          .eq("is_archived", false)
          .order("sort_order")
          .order("name")
          .throwOnError(),
        supabase
          .from("departments")
          .select("id, name")
          .eq("is_archived", false)
          .order("name")
          .limit(1000)
          .throwOnError(),
        supabase
          .from("contacts")
          .select("id, full_name")
          .eq("is_archived", false)
          .order("full_name")
          .limit(1000)
          .throwOnError(),
      ]);
    const statusOptions = statuses.map((s) => ({
      id: s.id,
      label: s.label,
      kind: s.kind as StatusKind,
      isArchived: s.isArchived,
    }));
    return {
      statuses: statusOptions,
      outcomes: outcomes.map((o) => ({ id: o.id, label: o.label })),
      committees: committees.data ?? [],
      members: members
        .filter((m) => m.active)
        .map((m) => ({ id: m.id, name: m.name })),
      departments: departments.data ?? [],
      contacts: (contacts.data ?? []).map((c) => ({
        id: c.id,
        name: c.full_name,
      })),
      abandonStatusId:
        statusOptions.find((s) => s.kind === "discontinued" && !s.isArchived)
          ?.id ?? null,
    };
  },
);

const COLUMNS =
  "id, ref, title, status_id, category_id, originating_member_id, start_date, target_date, created_at, last_update_at, closed_at, outcome_id, outcome_explanation, progress_summary, custom_fields, initiative_owners(role, member_id, committee_id)";

export type ListQuery = {
  filters: Filters;
  scope: Scope;
  customFilters: CustomFieldFilters;
  /** Recently Completed: only closed initiatives, newest first. */
  closedOnly?: boolean;
  /**
   * Opened from a dashboard number (`metric=<key>`): exactly the initiatives it counts for
   * the same filters (public.metric_initiatives). The scope does not apply.
   */
  metric?: MetricLink | null;
};

export type InitiativeList = {
  rows: InitiativeListRow[];
  /** Matching initiatives, which can exceed the rows loaded (LIST_LIMIT). */
  total: number;
};

export async function listInitiativeRows(
  query: ListQuery,
  access: Access,
): Promise<InitiativeList> {
  const supabase = await createClient();
  let request = (
    query.metric
      ? supabase.rpc(
          "metric_initiatives",
          {
            p_key: query.metric.key,
            p_filters: filtersToJson(query.filters),
            p_custom: { initiative: query.customFilters },
            ...(query.metric.group ? { p_group: query.metric.group } : {}),
          },
          { count: "exact" },
        )
      : supabase.rpc(
          "filter_initiatives",
          {
            p_filters: filtersToJson(query.filters),
            p_scope: query.closedOnly ? "all" : query.scope,
            p_custom: query.customFilters,
          },
          { count: "exact" },
        )
  ).select(COLUMNS);
  if (query.closedOnly)
    request = request
      .not("closed_at", "is", null)
      .order("closed_at", { ascending: false });
  else request = request.order("created_at", { ascending: false });
  const { data, count, error } = await request.order("id").limit(LIST_LIMIT);
  if (error) throw new Error(`initiative list: ${error.message}`);
  const found = data ?? [];

  const [members, categories, committees, ledCommittees, outcomes] =
    await Promise.all([
      getMemberDirectory(),
      getConfigList("categories", true),
      supabase.from("committees").select("id, name").throwOnError(),
      // The initiatives of the committees this person leads: all that edit rights need.
      access.leadCommitteeIds.length
        ? supabase
            .from("initiative_committees")
            .select("initiative_id, committee_id")
            .in("committee_id", [...access.leadCommitteeIds])
            .throwOnError()
        : Promise.resolve({ data: [] }),
      // Every outcome, archived included, so a closed initiative always shows its label.
      getConfigList("outcomes", true),
    ]);
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const committeeName = new Map(
    (committees.data ?? []).map((c) => [c.id, c.name]),
  );
  const categoryName = new Map(categories.map((c) => [c.id, c.label]));
  const outcomeName = new Map(outcomes.map((o) => [o.id, o.label]));
  const committeesOf = new Map<string, string[]>();
  for (const row of ledCommittees.data ?? []) {
    if (!row.initiative_id || !row.committee_id) continue;
    committeesOf.set(row.initiative_id, [
      ...(committeesOf.get(row.initiative_id) ?? []),
      row.committee_id,
    ]);
  }

  const rows = found.map((r): InitiativeListRow => {
    const owners = r.initiative_owners ?? [];
    const named = (role: "lead" | "supporter") =>
      owners
        .filter((o) => o.role === role)
        .map((o) =>
          o.member_id
            ? (memberName.get(o.member_id) ?? "A former member")
            : (committeeName.get(o.committee_id ?? "") ?? "A committee"),
        );
    const facts = {
      originatingMemberId: r.originating_member_id,
      memberOwnerIds: owners.flatMap((o) => (o.member_id ? [o.member_id] : [])),
      committeeOwnerIds: owners.flatMap((o) =>
        o.committee_id ? [o.committee_id] : [],
      ),
      committeeIds: committeesOf.get(r.id) ?? [],
    };
    return {
      id: r.id,
      ref: r.ref,
      title: r.title,
      statusId: r.status_id,
      category: categoryName.get(r.category_id) ?? "",
      leads: named("lead"),
      supporters: named("supporter"),
      originator: memberName.get(r.originating_member_id) ?? "A former member",
      startDate: r.start_date,
      targetDate: r.target_date,
      createdAt: r.created_at,
      lastUpdateAt: r.last_update_at,
      closedAt: r.closed_at,
      outcomeId: r.outcome_id,
      outcome: r.outcome_id ? (outcomeName.get(r.outcome_id) ?? null) : null,
      outcomeExplanation: r.outcome_explanation,
      progressSummary: r.progress_summary,
      customFields: valuesOf(r.custom_fields),
      canEdit: canEditInitiative(access, facts),
      canAbandon: canAbandonInitiative(access, facts),
    };
  });
  return { rows, total: count ?? rows.length };
}
