import "server-only";
import {
  memberNames,
  formatCustomFieldValue,
} from "@/lib/custom-fields/engine";
import { parseCustomFieldFilters } from "@/lib/custom-fields/filters";
import type { CustomFieldValues } from "@/lib/custom-fields/types";
import { parseDirectoryFilters } from "@/lib/directory-filters";
import { parseFilters, type ParamsLike } from "@/lib/filters";
import { parseCommunicationParams } from "@/lib/communication-views";
import { parseViewParams } from "@/lib/initiative-views";
import { parseMetricParam } from "@/lib/metric-links";
import { DEPARTMENT_KIND_LABELS } from "@/lib/schemas/directory";
import type { CsvValue } from "@/server/exports/csv";
import {
  getCommunicationOptions,
  listCommunicationRows,
} from "@/server/queries/communications";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { listDecisions } from "@/server/queries/decisions";
import { listContacts, listDepartments } from "@/server/queries/directory";
import {
  getInitiativeListOptions,
  listInitiativeRows,
} from "@/server/queries/initiative-list";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { can } from "@/lib/permissions";
import { getCommitteeIndex } from "@/server/queries/committees";
import { listMembers } from "@/server/queries/members";
import { parseFinanceListParams } from "@/lib/schemas/finance";
import { listFinanceRequests } from "@/server/queries/finance";
import { listMinutesForExport } from "@/server/queries/minutes";
import { listMetricTasks, listTasks } from "@/server/queries/tasks";
import type { TaskListMetric } from "@/lib/metric-links";
import type { CustomFieldDef } from "@/lib/custom-fields/types";

// CSV for the list pages (task 7.3). Each export reads with the same query function, the same
// URL parameters and the same session as the page it sits on, so it holds exactly the rows
// the page shows for those filters, and row security bounds them. Dates are ISO (YYYY-MM-DD,
// timestamps in UTC): sortable and unambiguous in a spreadsheet. The reports use American
// dates because people read them (docs/exports.md).

export const LIST_KINDS = [
  "initiatives",
  "communications",
  "contacts",
  "departments",
  "decisions",
  "tasks",
  "members",
  "committees",
  "finance",
  "minutes",
] as const;
export type ListKind = (typeof LIST_KINDS)[number];

export type CsvTable = {
  fileName: string;
  headers: string[];
  rows: CsvValue[][];
};

export function isListKind(value: string): value is ListKind {
  return (LIST_KINDS as readonly string[]).includes(value);
}

const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);
const join = (items: readonly string[]) => items.join("; ");

function customColumns(
  defs: readonly CustomFieldDef[],
  values: CustomFieldValues,
  members: ReturnType<typeof memberNames>,
): CsvValue[] {
  return defs.map((def) =>
    formatCustomFieldValue(def, values[def.key], members),
  );
}

export async function listCsv(
  kind: ListKind,
  params: URLSearchParams,
): Promise<CsvTable> {
  switch (kind) {
    case "initiatives":
      return initiatives(params);
    case "communications":
      return communications(params);
    case "contacts":
    case "departments":
      return directory(kind, params);
    case "decisions":
      return decisions(params);
    case "tasks":
      return tasks(params);
    case "members":
      return members();
    case "committees":
      return committeesCsv();
    case "finance":
      return finance(params);
    case "minutes":
      return minutesCsv(params);
  }
}

async function initiatives(params: ParamsLike): Promise<CsvTable> {
  const [access, defs, options, members] = await Promise.all([
    getMyAccess(),
    getCustomFieldDefs("initiative"),
    getInitiativeListOptions(),
    getMemberDirectory(),
  ]);
  const view = parseViewParams(params, access, defs);
  const list = await listInitiativeRows(
    {
      filters: parseFilters(params),
      scope: view.scope,
      customFilters: parseCustomFieldFilters(params, defs),
      closedOnly: view.view === "completed",
      metric: parseMetricParam(params, "initiatives"),
    },
    access,
  );
  const status = new Map(options.statuses.map((s) => [s.id, s.label]));
  const names = memberNames(members);
  return {
    fileName: "initiatives.csv",
    headers: [
      "ID",
      "Title",
      "Status",
      "Policy area",
      "Leads",
      "Supporters",
      "Originator",
      "Start date",
      "Target date",
      "Created",
      "Last update",
      "Closed",
      "Outcome",
      "Outcome explanation",
      "Progress summary",
      ...defs.map((d) => d.label),
    ],
    rows: list.rows.map((r) => [
      r.ref,
      r.title,
      status.get(r.statusId) ?? "",
      r.category,
      join(r.leads),
      join(r.supporters),
      r.originator,
      day(r.startDate),
      day(r.targetDate),
      day(r.createdAt),
      day(r.lastUpdateAt),
      day(r.closedAt),
      r.outcome,
      r.outcomeExplanation,
      r.progressSummary,
      ...customColumns(defs, r.customFields, names),
    ]),
  };
}

async function communications(params: ParamsLike): Promise<CsvTable> {
  const [defs, options, members] = await Promise.all([
    getCustomFieldDefs("communication"),
    getCommunicationOptions(),
    getMemberDirectory(),
  ]);
  const own = parseCommunicationParams(params);
  const metric = parseMetricParam(params, "communications");
  const list = await listCommunicationRows({
    filters: parseFilters(params),
    status: own.status,
    channel: own.channel,
    q: own.q,
    customFilters: parseCustomFieldFilters(params, defs),
    metric:
      metric?.key === "communications_active" ||
      metric?.key === "communications_pending"
        ? metric.key
        : null,
  });
  const status = new Map(options.statuses.map((s) => [s.id, s.label]));
  const channel = new Map(options.channels.map((c) => [c.id, c.label]));
  const names = memberNames(members);
  return {
    fileName: "communications.csv",
    headers: [
      "ID",
      "Date",
      "Subject",
      "Summary",
      "Contact",
      "Department",
      "Channel",
      "Status",
      "Responsible",
      "Open commitments",
      ...defs.map((d) => d.label),
    ],
    rows: list.rows.map((r) => [
      r.ref,
      day(r.occurredAt),
      r.subject,
      r.summary,
      r.contactName,
      r.departmentName,
      channel.get(r.channelId) ?? "",
      status.get(r.statusId) ?? "",
      r.responsible,
      r.openCommitments,
      ...customColumns(defs, r.customFields, names),
    ]),
  };
}

async function directory(
  kind: "contacts" | "departments",
  params: ParamsLike,
): Promise<CsvTable> {
  const filters = {
    ...parseDirectoryFilters(params),
    view:
      kind === "contacts" ? ("people" as const) : ("organizations" as const),
  };
  const [defs, members] = await Promise.all([
    getCustomFieldDefs(kind === "contacts" ? "contact" : "department"),
    getMemberDirectory(),
  ]);
  const names = memberNames(members);
  if (kind === "contacts") {
    const rows = await listContacts(filters);
    return {
      fileName: "contacts.csv",
      headers: [
        "ID",
        "Name",
        "Title",
        "Email",
        "Department ID",
        "Department",
        "Subject areas",
        "Last interaction",
        "Archived",
        ...defs.map((d) => d.label),
      ],
      rows: rows.map((r) => [
        r.ref,
        r.name,
        r.title,
        r.email,
        r.departmentRef,
        r.departmentName,
        join(r.subjectAreas),
        day(r.lastInteractionAt),
        r.isArchived,
        ...customColumns(defs, r.customFields, names),
      ]),
    };
  }
  const rows = await listDepartments(filters);
  return {
    fileName: "departments.csv",
    headers: [
      "ID",
      "Name",
      "Type",
      "Email",
      "Subject areas",
      "Contacts",
      "Last interaction",
      "Archived",
      ...defs.map((d) => d.label),
    ],
    rows: rows.map((r) => [
      r.ref,
      r.name,
      DEPARTMENT_KIND_LABELS[r.kind],
      r.email,
      join(r.subjectAreas),
      r.contactCount,
      day(r.lastInteractionAt),
      r.isArchived,
      ...customColumns(defs, r.customFields, names),
    ]),
  };
}

async function decisions(params: ParamsLike): Promise<CsvTable> {
  const raw = params instanceof URLSearchParams ? params.get("q") : params.q;
  const q = ((Array.isArray(raw) ? raw[0] : raw) ?? "").slice(0, 120);
  const rows = await listDecisions(q);
  return {
    fileName: "decisions.csv",
    headers: ["ID", "Title", "Decided on", "Decided by", "Description"],
    rows: rows.map((r) => [
      r.ref,
      r.title,
      r.decidedOn,
      r.decidedBy,
      r.description,
    ]),
  };
}

/**
 * The Calendar and Follow-Ups page's task list, from its own parameters: `metric=<key>` plus
 * the shared filters (a dashboard number's follow-ups), else `member=<id|all>` (Leadership
 * only, as on the page) or the caller's own.
 */
async function tasks(params: URLSearchParams): Promise<CsvTable> {
  const [access, directory] = await Promise.all([
    getMyAccess(),
    getMemberDirectory(),
  ]);
  const metric = parseMetricParam(params, "tasks");
  let rows;
  if (metric) {
    rows = await listMetricTasks(
      metric.key as TaskListMetric,
      parseFilters(params),
    );
  } else {
    const requested = can(access, "view_all_calendars")
      ? params.get("member")
      : null;
    const chosen = directory.find((m) => m.id === requested);
    rows =
      requested === "all"
        ? await listTasks({ all: true })
        : chosen
          ? await listTasks({ ownerId: chosen.id })
          : access.memberId
            ? await listTasks({ ownerId: access.memberId })
            : [];
  }
  return {
    fileName: "follow-ups.csv",
    headers: [
      "ID",
      "Title",
      "Details",
      "Status",
      "Due",
      "Closed",
      "Owner",
      "Initiative",
      "Communication",
      "Contact",
      "Department",
    ],
    rows: rows.map((r) => [
      r.ref,
      r.title,
      r.details,
      r.status,
      r.dueDate,
      day(r.closedAt),
      r.ownerName,
      r.initiative?.ref ?? null,
      r.communication?.ref ?? null,
      r.contact?.ref ?? null,
      r.department?.ref ?? null,
    ]),
  };
}

/** The Members page: active members with their current positions. */
async function members(): Promise<CsvTable> {
  const rows = (await listMembers()).filter((m) => m.status === "active");
  return {
    fileName: "members.csv",
    headers: ["Name", "Positions"],
    rows: rows.map((m) => [m.name, join(m.positions)]),
  };
}

/** The Committees page: each committee with its active and overdue-update counts. */
async function committeesCsv(): Promise<CsvTable> {
  const rows = await getCommitteeIndex();
  return {
    fileName: "committees.csv",
    headers: [
      "Committee",
      "Kind",
      "Description",
      "Active initiatives",
      "Overdue updates",
    ],
    rows: rows.map((c) => [c.name, c.kind, c.description, c.active, c.overdue]),
  };
}

/** Most finance rows one export holds (the list pages through them 25 at a time). */
const FINANCE_EXPORT_ROWS = 2000;

/**
 * The Finance page's list, from its own parameters, every page of it. Amounts are dollars.
 * Empty for a caller without finance access (the route refuses them before this runs).
 */
async function finance(params: ParamsLike): Promise<CsvTable> {
  const query = parseFinanceListParams(
    params instanceof URLSearchParams
      ? Object.fromEntries(params.entries())
      : params,
  );
  const rows = [];
  for (let page = 1; rows.length < FINANCE_EXPORT_ROWS; page += 1) {
    const list = await listFinanceRequests({ ...query, page });
    rows.push(...list.rows);
    if (rows.length >= list.total || list.rows.length === 0) break;
  }
  const dollars = (cents: number | null) =>
    cents === null ? null : cents / 100;
  return {
    fileName: "finance-requests.csv",
    headers: [
      "ID",
      "Request",
      "RSO",
      "Requested ($)",
      "Approved ($)",
      "Status",
      "Due",
      "Overdue",
      "SGA contact",
      "PO or invoice",
      "Archived",
      "Created",
      "Closed",
    ],
    rows: rows.map((r) => [
      r.ref,
      r.title,
      r.rsoName,
      dollars(r.requestedAmountCents),
      dollars(r.approvedAmountCents),
      r.statusLabel,
      r.dueDate,
      r.isOverdue,
      r.sgaContactName,
      r.poInvoiceNumber,
      r.isArchived,
      day(r.createdAt),
      day(r.closedAt),
    ]),
  };
}

/**
 * Meeting minutes the caller may read, optionally for one committee (`committee=<id>`).
 * Only the list (title, date, counts and the records made), not the minutes' text.
 */
async function minutesCsv(params: ParamsLike): Promise<CsvTable> {
  const raw =
    params instanceof URLSearchParams
      ? params.get("committee")
      : params.committee;
  const committee =
    typeof raw === "string" && /^[0-9a-f-]{36}$/i.test(raw) ? raw : undefined;
  const rows = await listMinutesForExport(committee);
  return {
    fileName: "meeting-minutes.csv",
    headers: [
      "Committee",
      "Meeting date",
      "Title",
      "Review",
      "Uploaded by",
      "Pending",
      "Accepted",
      "Rejected",
      "Records made",
    ],
    rows: rows.map((r) => [
      r.committeeName,
      r.meetingDate,
      r.title,
      r.status === "reviewed" ? "Reviewed" : "Needs review",
      r.uploadedByName,
      r.pending,
      r.accepted,
      r.rejected,
      join(r.records.map((x) => x.ref)),
    ]),
  };
}
