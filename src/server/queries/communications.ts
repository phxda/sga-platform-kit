import "server-only";
import type { CommunicationListMetric } from "@/lib/metric-links";
import { cache } from "react";
import type { CommStatusKind } from "@/lib/communications";
import type { CustomFieldFilters } from "@/lib/custom-fields/filters";
import { valuesOf, type CustomFieldValues } from "@/lib/custom-fields/types";
import { filtersToJson, type Filters } from "@/lib/filters";
import { createClient } from "@/lib/supabase/server";
import { getConfigList } from "@/server/queries/config-lists";
import { safeSearch } from "@/server/queries/directory";
import { getMemberDirectory } from "@/server/queries/members";

// Reads for the communications log (task 3.9), under the caller's session. The list calls
// public.filter_communications, the SQL form of the shared filter contract (ARCHITECTURE.md
// 7); the detail page reads one communication with its participants, responses and
// commitments. Row security decides what is visible at all.

/** The most rows the list loads. The list says so when there are more. */
export const COMM_LIST_LIMIT = 500;

export type CommStatusOption = {
  id: string;
  label: string;
  kind: CommStatusKind;
  isDefault: boolean;
  isArchived: boolean;
};

export type CommChannelOption = {
  id: string;
  label: string;
  /** email, meeting, call or other: "Record meeting outcome" preselects the meeting kind. */
  kind: string | null;
  isDefault: boolean;
  isArchived: boolean;
};

export type ContactChoice = {
  id: string;
  ref: string;
  name: string;
  title: string | null;
  departmentId: string | null;
  departmentName: string | null;
};

/** The lists the log form and the filters choose from. */
export const getCommunicationOptions = cache(async () => {
  const supabase = await createClient();
  const [channels, statuses, members, contacts] = await Promise.all([
    getConfigList("communication_channels", true),
    getConfigList("communication_statuses", true),
    getMemberDirectory(),
    supabase
      .from("contacts")
      .select("id, ref, full_name, title, department_id, departments(name)")
      .eq("is_archived", false)
      .order("full_name")
      .limit(2000)
      .throwOnError(),
  ]);
  return {
    channels: channels.map((c): CommChannelOption => ({
      id: c.id,
      label: c.label,
      kind: c.kind,
      isDefault: c.isDefault,
      isArchived: c.isArchived,
    })),
    statuses: statuses.map((s): CommStatusOption => ({
      id: s.id,
      label: s.label,
      kind: s.kind as CommStatusKind,
      isDefault: s.isDefault,
      isArchived: s.isArchived,
    })),
    members: members.map((m) => ({ id: m.id, name: m.name, active: m.active })),
    contacts: (contacts.data ?? []).map((c): ContactChoice => ({
      id: c.id,
      ref: c.ref,
      name: c.full_name,
      title: c.title,
      departmentId: c.department_id,
      departmentName: c.departments?.name ?? null,
    })),
  };
});
export type CommunicationOptions = Awaited<
  ReturnType<typeof getCommunicationOptions>
>;

export type CommunicationListRow = {
  id: string;
  ref: string;
  occurredAt: string;
  subject: string;
  summary: string;
  contactId: string;
  contactRef: string | null;
  contactName: string;
  departmentId: string | null;
  departmentRef: string | null;
  departmentName: string | null;
  channelId: string;
  statusId: string;
  responsibleId: string;
  responsible: string;
  openCommitments: number;
  customFields: CustomFieldValues;
};

export type CommunicationList = {
  rows: CommunicationListRow[];
  /** Matching communications, which can exceed the rows loaded (COMM_LIST_LIMIT). */
  total: number;
};

export type CommunicationListQuery = {
  filters: Filters;
  /** Communication status ids (the list's own status filter). */
  status: string[];
  channel: string[];
  q: string;
  customFilters: CustomFieldFilters;
  /**
   * Opened from a dashboard number (`metric=<key>`): exactly the communications it counts
   * for the same filters (public.metric_communications). The list's own status and channel
   * filters still narrow it; the text search does not apply.
   */
  metric?: CommunicationListMetric | null;
};

const LIST_COLUMNS =
  "id, ref, occurred_at, subject, summary, contact_id, department_id, channel_id, status_id, responsible_member_id, custom_fields, contacts(full_name, ref), departments(name, ref), members!responsible_member_id(display_name), communication_commitments(status)";

export async function listCommunicationRows(
  query: CommunicationListQuery,
): Promise<CommunicationList> {
  const supabase = await createClient();
  const q = safeSearch(query.q);
  let request = query.metric
    ? supabase
        .rpc(
          "metric_communications",
          {
            p_key: query.metric,
            p_filters: filtersToJson(query.filters),
            p_custom: { communication: query.customFilters },
          },
          { count: "exact" },
        )
        .select(LIST_COLUMNS)
    : supabase
        .rpc(
          "filter_communications",
          {
            p_filters: filtersToJson(query.filters),
            p_extra: {
              status: query.status,
              channel: query.channel,
              ...(q ? { q } : {}),
            },
            p_custom: query.customFilters,
          },
          { count: "exact" },
        )
        .select(LIST_COLUMNS);
  if (query.metric && query.status.length)
    request = request.in("status_id", query.status);
  if (query.metric && query.channel.length)
    request = request.in("channel_id", query.channel);
  const { data, count, error } = await request
    .order("occurred_at", { ascending: false })
    .order("id")
    .limit(COMM_LIST_LIMIT);
  if (error) throw new Error(`communication list: ${error.message}`);
  type Row = {
    id: string;
    ref: string;
    occurred_at: string;
    subject: string;
    summary: string;
    contact_id: string;
    department_id: string | null;
    channel_id: string;
    status_id: string;
    responsible_member_id: string;
    custom_fields: unknown;
    contacts: { full_name: string; ref: string } | null;
    departments: { name: string; ref: string } | null;
    members: { display_name: string } | null;
    communication_commitments: { status: string }[];
  };
  const rows = ((data ?? []) as unknown as Row[]).map(
    (r): CommunicationListRow => ({
      id: r.id,
      ref: r.ref,
      occurredAt: r.occurred_at,
      subject: r.subject,
      summary: r.summary,
      contactId: r.contact_id,
      contactRef: r.contacts?.ref ?? null,
      contactName: r.contacts?.full_name ?? "A removed contact",
      departmentId: r.department_id,
      departmentRef: r.departments?.ref ?? null,
      departmentName: r.departments?.name ?? null,
      channelId: r.channel_id,
      statusId: r.status_id,
      responsibleId: r.responsible_member_id,
      responsible: r.members?.display_name ?? "A former member",
      openCommitments: r.communication_commitments.filter(
        (c) => c.status === "open",
      ).length,
      customFields: valuesOf(r.custom_fields),
    }),
  );
  return { rows, total: count ?? rows.length };
}

export type CommunicationRecord = {
  id: string;
  ref: string;
  occurredAt: string;
  subject: string;
  summary: string;
  questionsRaised: string | null;
  sourceUrl: string | null;
  outcome: string | null;
  closureNotes: string | null;
  closedAt: string | null;
  contact: { id: string; ref: string; name: string; title: string | null };
  department: { id: string; ref: string; name: string } | null;
  channelId: string;
  statusId: string;
  responsibleMemberId: string;
  createdBy: string | null;
  createdAt: string;
  customFields: CustomFieldValues;
  participantIds: string[];
  responses: {
    id: string;
    receivedAt: string;
    summary: string;
    responderName: string;
    responderContact: { ref: string } | null;
    recordedBy: string | null;
  }[];
  commitments: {
    id: string;
    party: "sga" | "external";
    description: string;
    dueDate: string | null;
    status: "open" | "fulfilled" | "dropped";
    resolvedAt: string | null;
  }[];
};

export const getCommunicationRecord = cache(
  async (ref: string): Promise<CommunicationRecord | null> => {
    const supabase = await createClient();
    const { data: c } = await supabase
      .from("communications")
      .select(
        "id, ref, occurred_at, subject, summary, questions_raised, source_url, outcome, closure_notes, closed_at, channel_id, status_id, responsible_member_id, created_by, created_at, custom_fields, contacts(id, ref, full_name, title), departments(id, ref, name)",
      )
      .eq("ref", ref)
      .maybeSingle()
      .throwOnError();
    if (!c || !c.contacts) return null;
    const [participants, responses, commitments] = await Promise.all([
      supabase
        .from("communication_participants")
        .select("member_id")
        .eq("communication_id", c.id)
        .throwOnError(),
      supabase
        .from("communication_responses")
        .select(
          "id, received_at, summary, responder_name, recorded_by, contacts(ref, full_name)",
        )
        .eq("communication_id", c.id)
        .order("received_at", { ascending: false })
        .throwOnError(),
      supabase
        .from("communication_commitments")
        .select("id, party, description, due_date, status, resolved_at")
        .eq("communication_id", c.id)
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at")
        .throwOnError(),
    ]);
    return {
      id: c.id,
      ref: c.ref,
      occurredAt: c.occurred_at,
      subject: c.subject,
      summary: c.summary,
      questionsRaised: c.questions_raised,
      sourceUrl: c.source_url,
      outcome: c.outcome,
      closureNotes: c.closure_notes,
      closedAt: c.closed_at,
      contact: {
        id: c.contacts.id,
        ref: c.contacts.ref,
        name: c.contacts.full_name,
        title: c.contacts.title,
      },
      department: c.departments,
      channelId: c.channel_id,
      statusId: c.status_id,
      responsibleMemberId: c.responsible_member_id,
      createdBy: c.created_by,
      createdAt: c.created_at,
      customFields: valuesOf(c.custom_fields),
      participantIds: (participants.data ?? []).map((p) => p.member_id),
      responses: (responses.data ?? []).map((r) => ({
        id: r.id,
        receivedAt: r.received_at,
        summary: r.summary,
        responderName: r.contacts?.full_name ?? r.responder_name ?? "Unknown",
        responderContact: r.contacts ? { ref: r.contacts.ref } : null,
        recordedBy: r.recorded_by,
      })),
      commitments: (commitments.data ?? []).map((m) => ({
        id: m.id,
        party: m.party,
        description: m.description,
        dueDate: m.due_date,
        status: m.status,
        resolvedAt: m.resolved_at,
      })),
    };
  },
);
