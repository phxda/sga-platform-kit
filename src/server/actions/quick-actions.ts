"use server";

import { fail, ok, type ActionResult } from "@/lib/action-result";
import type { TaskLink } from "@/lib/schemas/tasks";
import type { MemberChoice } from "@/lib/custom-fields/engine";
import type { CustomFieldDef } from "@/lib/custom-fields/types";
import { addDaysIso, todayIso } from "@/lib/dates";
import {
  isClosedKind,
  statusChoices,
  type StatusChoice,
} from "@/lib/initiative-page";
import {
  can,
  canAbandonInitiative,
  canEditInitiative,
  type Access,
} from "@/lib/permissions";
import { quickAction, recordFromPath } from "@/lib/quick-actions";
import type { RecordType } from "@/lib/record-types";
import type { StatusKind } from "@/lib/status-kinds";
import { createClient } from "@/lib/supabase/server";
import { getConfigList } from "@/server/queries/config-lists";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { getDirectoryOptions } from "@/server/queries/directory";
import { getMaxUploadMb } from "@/server/queries/documents";
import {
  getInitiativeFormOptions,
  type InitiativeFormOptions,
} from "@/server/queries/initiatives";
import { getLinkedRecords, searchLinkable } from "@/server/queries/links";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import {
  getMinutesUploadData,
  type MinutesUploadData,
} from "@/server/queries/minutes";

// Loaders for the +New sheets (task 4.1). Each sheet loads its lists when it opens, so the
// pages that offer +New (all of them) pay nothing. `pathname` is the page the sheet opened
// over; the record it shows is what the new record is pre-linked to. Every read runs under
// the member's session, and the writes go through the existing actions, so RLS decides.

/** The record on screen, as the sheets show and link it. */
export type QuickContext = {
  type: RecordType;
  id: string;
  ref: string | null;
  title: string;
};

async function contextFor(pathname: unknown): Promise<QuickContext | null> {
  const parsed = typeof pathname === "string" ? recordFromPath(pathname) : null;
  if (!parsed) return null;
  const [found] = await searchLinkable(parsed.ref, [parsed.type], 1);
  return found
    ? { type: found.type, id: found.id, ref: found.ref, title: found.title }
    : null;
}

const denied = (action: Parameters<typeof quickAction>[0]) =>
  fail(
    "forbidden",
    `You don't have permission to ${quickAction(action).label.toLowerCase()}.`,
  );

const activeMembers = (members: MemberChoice[]) =>
  members.filter((m) => m.active).map((m) => ({ id: m.id, name: m.name }));

// ---------------------------------------------------------------------------------------

export type InitiativeSheetData = {
  options: InitiativeFormOptions;
  defs: CustomFieldDef[];
  members: MemberChoice[];
  meId: string;
  canChangeOriginator: boolean;
  context: QuickContext | null;
};

export async function loadInitiativeSheet(
  pathname: unknown,
): Promise<ActionResult<InitiativeSheetData>> {
  const access = await getMyAccess();
  if (!can(access, "create_initiative") || !access.memberId)
    return denied("initiative");
  const [options, defs, members, context] = await Promise.all([
    getInitiativeFormOptions(),
    getCustomFieldDefs("initiative"),
    getMemberDirectory(),
    contextFor(pathname),
  ]);
  return ok({
    options,
    defs,
    members,
    meId: access.memberId,
    canChangeOriginator: can(access, "edit_any_initiative"),
    context,
  });
}

// ---------------------------------------------------------------------------------------

export type ContactSheetData = {
  defs: CustomFieldDef[];
  members: MemberChoice[];
  departments: { id: string; name: string }[];
  /** A department page's department, or a contact page's contact's department. */
  departmentId: string | null;
  /** Opened over a department page: the new contact shows there, so the sheet stays. */
  onDepartmentPage: boolean;
  /** Linked after the save; contacts and departments pre-select the department instead. */
  context: QuickContext | null;
};

export async function loadContactSheet(
  pathname: unknown,
): Promise<ActionResult<ContactSheetData>> {
  const access = await getMyAccess();
  if (!can(access, "log_records")) return denied("contact");
  const [defs, members, options, context] = await Promise.all([
    getCustomFieldDefs("contact"),
    getMemberDirectory(),
    getDirectoryOptions(),
    contextFor(pathname),
  ]);
  let departmentId: string | null = null;
  if (context?.type === "department") departmentId = context.id;
  if (context?.type === "contact") {
    const supabase = await createClient();
    const { data } = await supabase
      .from("contacts")
      .select("department_id")
      .eq("id", context.id)
      .maybeSingle();
    departmentId = data?.department_id ?? null;
  }
  return ok({
    defs,
    members,
    departments: options.departments.map((d) => ({ id: d.id, name: d.name })),
    departmentId,
    onDepartmentPage: context?.type === "department",
    context:
      context && context.type !== "contact" && context.type !== "department"
        ? context
        : null,
  });
}

// ---------------------------------------------------------------------------------------

export async function loadDecisionSheet(
  pathname: unknown,
): Promise<ActionResult<{ context: QuickContext | null }>> {
  const access = await getMyAccess();
  if (!can(access, "log_records")) return denied("decision");
  return ok({ context: await contextFor(pathname) });
}

// ---------------------------------------------------------------------------------------

export type UpdatableInitiative = {
  id: string;
  ref: string;
  title: string;
  statusId: string;
  /** The statuses this member may move it to (statusChoices). */
  statuses: StatusChoice[];
};

export type PostUpdateSheetData = {
  initiatives: UpdatableInitiative[];
  /** The initiative on screen, or the one the record on screen is linked to. */
  selectedId: string | null;
  allStatuses: StatusChoice[];
  outcomes: { id: string; label: string }[];
  members: { id: string; name: string }[];
  meId: string;
};

/** Open initiatives this member may post updates on, most recently updated first. */
async function updatableInitiatives(
  access: Access,
  allStatuses: StatusChoice[],
  pickable: StatusChoice[],
): Promise<UpdatableInitiative[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("initiatives")
    .select(
      "id, ref, title, status_id, originating_member_id, initiative_owners(member_id, committee_id)",
    )
    .order("last_update_at", { ascending: false })
    .limit(500);
  const kindOf = new Map(allStatuses.map((s) => [s.id, s.kind]));
  const open = (data ?? []).filter(
    (i) => !isClosedKind(kindOf.get(i.status_id)),
  );

  // Committee scope only matters to Committee Leads without the "any" capability.
  const scoped = new Map<string, string[]>();
  if (
    can(access, "edit_committee_initiative") &&
    !can(access, "edit_any_initiative") &&
    access.leadCommitteeIds.length
  ) {
    const { data: scopes } = await supabase
      .from("initiative_committees")
      .select("initiative_id, committee_id")
      .in("committee_id", [...access.leadCommitteeIds]);
    for (const s of scopes ?? []) {
      if (!s.initiative_id || !s.committee_id) continue;
      scoped.set(s.initiative_id, [
        ...(scoped.get(s.initiative_id) ?? []),
        s.committee_id,
      ]);
    }
  }

  return open
    .filter((i) =>
      canEditInitiative(access, {
        originatingMemberId: i.originating_member_id,
        memberOwnerIds: i.initiative_owners.flatMap((o) =>
          o.member_id ? [o.member_id] : [],
        ),
        committeeOwnerIds: i.initiative_owners.flatMap((o) =>
          o.committee_id ? [o.committee_id] : [],
        ),
        committeeIds: scoped.get(i.id) ?? [],
      }),
    )
    .map((i) => {
      const choices = statusChoices(
        pickable,
        i.status_id,
        canAbandonInitiative(access, {
          originatingMemberId: i.originating_member_id,
        }),
      );
      // A status archived since it was set still shows as the current one.
      const current = allStatuses.find((s) => s.id === i.status_id);
      return {
        id: i.id,
        ref: i.ref,
        title: i.title,
        statusId: i.status_id,
        statuses:
          current && !choices.some((s) => s.id === current.id)
            ? [current, ...choices]
            : choices,
      };
    });
}

export async function loadPostUpdateSheet(
  pathname: unknown,
): Promise<ActionResult<PostUpdateSheetData>> {
  const access = await getMyAccess();
  if (
    !access.memberId ||
    !quickAction("update").capabilities.some((c) => can(access, c))
  )
    return denied("update");
  const [statuses, outcomes, members, context] = await Promise.all([
    getConfigList("initiative_statuses", true),
    getConfigList("outcomes"),
    getMemberDirectory(),
    contextFor(pathname),
  ]);
  const allStatuses = statuses.map((s) => ({
    id: s.id,
    label: s.label,
    kind: s.kind as StatusKind,
  }));
  const pickable = statuses
    .filter((s) => !s.isArchived)
    .map((s) => ({ id: s.id, label: s.label, kind: s.kind as StatusKind }));
  const initiatives = await updatableInitiatives(access, allStatuses, pickable);
  const updatable = new Set(initiatives.map((i) => i.id));

  let selectedId: string | null = null;
  if (context?.type === "initiative") {
    if (updatable.has(context.id)) selectedId = context.id;
  } else if (context) {
    const linked = await getLinkedRecords(context.type, context.id);
    selectedId =
      linked.find((l) => l.type === "initiative" && updatable.has(l.id))?.id ??
      null;
  }
  return ok({
    initiatives,
    selectedId,
    allStatuses,
    outcomes: outcomes.map((o) => ({ id: o.id, label: o.label })),
    members: activeMembers(members),
    meId: access.memberId,
  });
}

// ---------------------------------------------------------------------------------------

export type FollowUpSheetData = {
  members: { id: string; name: string }[];
  meId: string;
  /** Empty where the task stands alone (a decision, or no record on screen). */
  link: TaskLink;
  context: QuickContext | null;
  defaultTitle: string;
  defaultDueDate: string;
};

/** A week out: a sensible first deadline, changed in one tap. */
const FOLLOW_UP_DAYS = 7;

export async function loadFollowUpSheet(
  pathname: unknown,
): Promise<ActionResult<FollowUpSheetData>> {
  const access = await getMyAccess();
  if (!can(access, "log_records") || !access.memberId)
    return denied("follow-up");
  const [members, context] = await Promise.all([
    getMemberDirectory(),
    contextFor(pathname),
  ]);
  const link: TaskLink =
    context?.type === "initiative"
      ? { initiativeId: context.id }
      : context?.type === "communication"
        ? { communicationId: context.id }
        : context?.type === "contact"
          ? { contactId: context.id }
          : context?.type === "department"
            ? { departmentId: context.id }
            : {};
  const defaultTitle =
    context?.type === "contact" || context?.type === "department"
      ? `Follow up with ${context.title}`
      : "";
  return ok({
    members: activeMembers(members),
    meId: access.memberId,
    link,
    context,
    defaultTitle,
    defaultDueDate: addDaysIso(todayIso(), FOLLOW_UP_DAYS),
  });
}

// ---------------------------------------------------------------------------------------

export async function loadDocumentSheet(
  pathname: unknown,
): Promise<
  ActionResult<{ maxUploadMb: number; context: QuickContext | null }>
> {
  const access = await getMyAccess();
  if (!can(access, "log_records")) return denied("document");
  const [maxUploadMb, context] = await Promise.all([
    getMaxUploadMb(),
    contextFor(pathname),
  ]);
  return ok({ maxUploadMb, context });
}

// ---------------------------------------------------------------------------------------

export type MinutesSheetData = MinutesUploadData & {
  /** On a committee's page, that committee is chosen to start with. */
  committeeId: string | undefined;
};

export async function loadMinutesSheet(
  pathname: unknown,
): Promise<ActionResult<MinutesSheetData>> {
  const access = await getMyAccess();
  if (!can(access, "log_records")) return denied("minutes");
  const data = await getMinutesUploadData();
  const onCommittee =
    typeof pathname === "string"
      ? /^\/committees\/([0-9a-f-]{36})(?:\/|$)/i.exec(pathname)?.[1]
      : undefined;
  return ok({ ...data, committeeId: onCommittee });
}
