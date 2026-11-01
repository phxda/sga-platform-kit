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
import { listTasks } from "@/server/queries/tasks";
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
      return tasks();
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

/** The signed-in member's own follow-ups (My Work), the list the tasks table shows. */
async function tasks(): Promise<CsvTable> {
  const access = await getMyAccess();
  const rows = access.memberId
    ? await listTasks({ ownerId: access.memberId })
    : [];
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
    ]),
  };
}
