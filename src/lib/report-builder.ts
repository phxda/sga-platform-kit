// The custom report builder's vocabulary (task 7.2, ARCHITECTURE.md section 8 "Task 7.2 as
// built"). Client-safe. A report is a definition: a record type, rows or totals, fields and
// measures, conditions, the shared filters, a sort and a limit. Every name in a definition is
// one listed here (or `cf.<key>` for an active custom field), and the database's compiler
// (public.run_report, migration 20261031000030) checks the same whitelist again, so a
// definition is never SQL. `src/lib/report-builder.test.ts` keeps this catalog and the
// migration's in step.

import { COMM_KIND, type CommStatusKind } from "@/lib/communications";
import { describeCustomField } from "@/lib/custom-fields/engine";
import {
  activeDefs,
  type CustomFieldDef,
  type CustomFieldEntity,
} from "@/lib/custom-fields/types";
import { formatDate, formatMonthYear } from "@/lib/dates";
import { DEPARTMENT_KIND_LABELS } from "@/lib/schemas/directory";
import {
  DEFAULT_STATUS_LABEL,
  STATUS_KINDS,
  type StatusKind,
} from "@/lib/status-kinds";

export const REPORT_ENTITIES = [
  "initiatives",
  "communications",
  "tasks",
  "members",
  "committees",
  "departments",
] as const;
export type ReportEntity = (typeof REPORT_ENTITIES)[number];

export const ENTITY_LABELS: Record<
  ReportEntity,
  { plural: string; singular: string }
> = {
  initiatives: { plural: "Initiatives", singular: "initiative" },
  communications: { plural: "Communications", singular: "communication" },
  tasks: { plural: "Tasks and follow-ups", singular: "task" },
  members: { plural: "Members", singular: "member" },
  committees: { plural: "Committees", singular: "committee" },
  departments: { plural: "Departments", singular: "department" },
};

/** What the period and filters mean for each record type, said under the filter bar. */
export const ENTITY_FILTER_HELP: Record<ReportEntity, string> = {
  initiatives:
    "Initiatives active in the period that match the filters, as on the Initiatives list.",
  communications:
    "Communications that took place in the period and match the filters, as on the Communications log.",
  tasks:
    "Tasks open at some point in the period that match the filters. Status and outcome do not apply.",
  members:
    "The member filter chooses which members are rows; the period and the other filters shape their counts, as in the Senator report.",
  committees:
    "The committee filter chooses which committees are rows; the period and the other filters shape their counts, as in the committee report.",
  departments:
    "The department filter chooses which departments are rows; the period and the other filters shape their counts.",
};

/** The record types whose custom fields a report can use. */
export const ENTITY_CUSTOM_FIELDS: Partial<
  Record<ReportEntity, CustomFieldEntity>
> = {
  initiatives: "initiative",
  communications: "communication",
  departments: "department",
};

export type FieldKind =
  | "text"
  | "number"
  | "date"
  | "boolean"
  | "option"
  | "member"
  | "enum"
  | "count"
  | "multi";

export type Choice = { value: string; label: string };

export type ReportField = {
  id: string;
  label: string;
  kind: FieldKind;
  /** Enum and custom select fields: the values, with their labels. */
  choices?: readonly Choice[];
  /** Which status glyphs its values take (statuses are always shown as StatusBadge). */
  status?: "initiative" | "communication" | "task";
  /** Where an option's id leads, for links in the table. */
  link?: "member" | "initiative" | "communication" | "department";
  /** Option fields whose values are records: the list a condition picks from. */
  source?: OptionSource;
};

/** The lists a condition on an option field picks its values from. */
export const OPTION_SOURCES = [
  "member",
  "committee",
  "initiative_status",
  "category",
  "outcome",
  "contact",
  "department",
  "channel",
  "communication_status",
] as const;
export type OptionSource = (typeof OPTION_SOURCES)[number];
export type OptionSources = Record<OptionSource, readonly Choice[]>;

const kinds = <K extends string>(labels: Record<K, string>): Choice[] =>
  (Object.keys(labels) as K[]).map((value) => ({
    value,
    label: labels[value],
  }));

const STATUS_KIND_CHOICES = STATUS_KINDS.map((k) => ({
  value: k,
  label: DEFAULT_STATUS_LABEL[k],
}));

export const COMM_STATUS_KIND_LABELS: Record<CommStatusKind, string> = {
  awaiting_response: "Awaiting response",
  responded: "Responded",
  follow_up: "Follow-up needed",
  closed: "Closed",
};

export const TASK_STATUS_LABELS = {
  open: "Open",
  done: "Done",
  cancelled: "Cancelled",
} as const;

/** Task statuses on the shared glyphs; the label is always shown. */
export const TASK_KIND: Record<keyof typeof TASK_STATUS_LABELS, StatusKind> = {
  open: "active",
  done: "done",
  cancelled: "discontinued",
};

const MEMBER_STATUS_LABELS = {
  invited: "Invited",
  active: "Active",
  deactivated: "Deactivated",
};

const COMMITTEE_KIND_LABELS = { standing: "Standing", executive: "Executive" };

/** The standard fields of each record type, in the order the builder lists them. */
export const REPORT_FIELDS: Record<ReportEntity, readonly ReportField[]> = {
  initiatives: [
    { id: "ref", label: "ID", kind: "text" },
    { id: "title", label: "Title", kind: "text" },
    {
      id: "status",
      label: "Status",
      kind: "option",
      status: "initiative",
      source: "initiative_status",
    },
    {
      id: "status_kind",
      label: "Status kind",
      kind: "enum",
      choices: STATUS_KIND_CHOICES,
      status: "initiative",
    },
    {
      id: "category",
      label: "Policy area",
      kind: "option",
      source: "category",
    },
    { id: "outcome", label: "Outcome", kind: "option", source: "outcome" },
    {
      id: "originator",
      label: "Started by",
      kind: "member",
      link: "member",
      source: "member",
    },
    { id: "leads", label: "Leads", kind: "text" },
    { id: "supporters", label: "Supporters", kind: "text" },
    { id: "committee", label: "Committee", kind: "multi", source: "committee" },
    { id: "start_date", label: "Start date", kind: "date" },
    { id: "target_date", label: "Target date", kind: "date" },
    { id: "created_on", label: "Created", kind: "date" },
    { id: "closed_on", label: "Closed", kind: "date" },
    { id: "last_update_on", label: "Last update", kind: "date" },
    { id: "days_to_close", label: "Days to close", kind: "number" },
    { id: "days_since_update", label: "Days since update", kind: "number" },
    { id: "is_open", label: "Open", kind: "boolean" },
    { id: "overdue_update", label: "Update overdue", kind: "boolean" },
    {
      id: "created_in_period",
      label: "Created in the period",
      kind: "boolean",
    },
    { id: "closed_in_period", label: "Closed in the period", kind: "boolean" },
    { id: "open_blockers", label: "Unresolved blockers", kind: "count" },
    {
      id: "updates_in_period",
      label: "Progress updates in the period",
      kind: "count",
    },
    { id: "open_tasks", label: "Open tasks", kind: "count" },
  ],
  communications: [
    { id: "ref", label: "ID", kind: "text" },
    { id: "subject", label: "Subject", kind: "text" },
    { id: "occurred_on", label: "Date", kind: "date" },
    {
      id: "responsible",
      label: "Responsible",
      kind: "member",
      link: "member",
      source: "member",
    },
    { id: "contact", label: "Contact", kind: "option", source: "contact" },
    {
      id: "department",
      label: "Department",
      kind: "option",
      link: "department",
      source: "department",
    },
    { id: "channel", label: "Channel", kind: "option", source: "channel" },
    {
      id: "status",
      label: "Status",
      kind: "option",
      status: "communication",
      source: "communication_status",
    },
    {
      id: "status_kind",
      label: "Status kind",
      kind: "enum",
      choices: kinds(COMM_STATUS_KIND_LABELS),
      status: "communication",
    },
    { id: "is_open", label: "Open", kind: "boolean" },
    { id: "closed_on", label: "Closed", kind: "date" },
    { id: "responses", label: "Responses", kind: "count" },
    { id: "open_commitments", label: "Open commitments", kind: "count" },
    { id: "open_follow_ups", label: "Open follow-ups", kind: "count" },
  ],
  tasks: [
    { id: "ref", label: "ID", kind: "text" },
    { id: "title", label: "Title", kind: "text" },
    {
      id: "owner",
      label: "Owner",
      kind: "member",
      link: "member",
      source: "member",
    },
    { id: "due_date", label: "Due", kind: "date" },
    {
      id: "status",
      label: "Status",
      kind: "enum",
      choices: kinds(TASK_STATUS_LABELS),
      status: "task",
    },
    { id: "is_overdue", label: "Overdue", kind: "boolean" },
    { id: "days_overdue", label: "Days overdue", kind: "number" },
    { id: "created_on", label: "Created", kind: "date" },
    { id: "closed_on", label: "Closed", kind: "date" },
    { id: "closed_in_period", label: "Closed in the period", kind: "boolean" },
    {
      id: "initiative",
      label: "Initiative",
      kind: "option",
      link: "initiative",
    },
    {
      id: "communication",
      label: "Communication",
      kind: "option",
      link: "communication",
    },
  ],
  members: [
    { id: "name", label: "Name", kind: "text" },
    {
      id: "status",
      label: "Account",
      kind: "enum",
      choices: kinds(MEMBER_STATUS_LABELS),
    },
    { id: "positions", label: "Positions", kind: "text" },
    {
      id: "committees",
      label: "Committees",
      kind: "multi",
      source: "committee",
    },
    { id: "initiatives_led", label: "Initiatives led", kind: "count" },
    {
      id: "initiatives_supported",
      label: "Initiatives supported",
      kind: "count",
    },
    { id: "open_led", label: "Open initiatives led (now)", kind: "count" },
    {
      id: "open_supported",
      label: "Open initiatives supported (now)",
      kind: "count",
    },
    { id: "completed", label: "Completed", kind: "count" },
    { id: "discontinued", label: "Abandoned / discontinued", kind: "count" },
    { id: "open_tasks", label: "Outstanding tasks (now)", kind: "count" },
    { id: "followups_completed", label: "Follow-ups completed", kind: "count" },
    {
      id: "communications_logged",
      label: "Communications logged",
      kind: "count",
    },
    {
      id: "communications_participated",
      label: "Communications taken part in",
      kind: "count",
    },
    {
      id: "progress_updates",
      label: "Progress updates submitted",
      kind: "count",
    },
  ],
  committees: [
    { id: "name", label: "Committee", kind: "text" },
    {
      id: "kind",
      label: "Kind",
      kind: "enum",
      choices: kinds(COMMITTEE_KIND_LABELS),
    },
    { id: "is_archived", label: "Archived", kind: "boolean" },
    { id: "members", label: "Members (now)", kind: "count" },
    { id: "initiatives", label: "Initiatives in the period", kind: "count" },
    { id: "active_initiatives", label: "Active", kind: "count" },
    { id: "completed_initiatives", label: "Completed", kind: "count" },
    {
      id: "discontinued_initiatives",
      label: "Abandoned / discontinued",
      kind: "count",
    },
    {
      id: "cross_committee",
      label: "Cross-committee collaborations",
      kind: "count",
    },
    { id: "outstanding_tasks", label: "Outstanding actions", kind: "count" },
    {
      id: "communications",
      label: "External communications",
      kind: "count",
    },
  ],
  departments: [
    { id: "ref", label: "ID", kind: "text" },
    { id: "name", label: "Name", kind: "text" },
    {
      id: "kind",
      label: "Kind",
      kind: "enum",
      choices: kinds(DEPARTMENT_KIND_LABELS),
    },
    {
      id: "parent",
      label: "Part of",
      kind: "option",
      link: "department",
      source: "department",
    },
    { id: "is_archived", label: "Archived", kind: "boolean" },
    { id: "relationship_owners", label: "Relationship owners", kind: "text" },
    { id: "last_interaction_on", label: "Last interaction", kind: "date" },
    { id: "contacts", label: "Contacts", kind: "count" },
    { id: "communications", label: "Communications", kind: "count" },
    { id: "initiatives", label: "Linked initiatives", kind: "count" },
  ],
};

const CUSTOM_KIND = {
  text: "text",
  number: "number",
  date: "date",
  option: "option",
  options: "multi",
  member: "member",
  boolean: "boolean",
} as const satisfies Record<
  ReturnType<typeof describeCustomField>["valueKind"],
  FieldKind
>;

/** A record type's fields: the standard ones, then its active custom fields (`cf.<key>`). */
export function fieldsFor(
  entity: ReportEntity,
  defs: readonly CustomFieldDef[],
): ReportField[] {
  const cfEntity = ENTITY_CUSTOM_FIELDS[entity];
  const custom = cfEntity
    ? activeDefs(defs.filter((d) => d.entity === cfEntity)).map((def) => {
        const d = describeCustomField(def);
        const kind = CUSTOM_KIND[d.valueKind];
        return {
          id: d.id,
          label: d.label,
          kind,
          ...(kind === "option" || kind === "multi"
            ? { choices: d.options }
            : {}),
          ...(kind === "member"
            ? { link: "member" as const, source: "member" as const }
            : {}),
        } satisfies ReportField;
      })
    : [];
  return [...REPORT_FIELDS[entity], ...custom];
}

export function findField(
  fields: readonly ReportField[],
  id: string,
): ReportField | undefined {
  return fields.find((f) => f.id === id);
}

// ---------------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------------

export const CONDITION_OPS = [
  "contains",
  "equals",
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "is",
  "in",
  "not_in",
  "is_set",
  "is_not_set",
] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

export const OPS_BY_KIND: Record<FieldKind, readonly ConditionOp[]> = {
  text: ["contains", "equals", "is_set", "is_not_set"],
  number: ["eq", "neq", "gt", "gte", "lt", "lte", "is_set", "is_not_set"],
  count: ["eq", "neq", "gt", "gte", "lt", "lte"],
  date: ["eq", "neq", "gt", "gte", "lt", "lte", "is_set", "is_not_set"],
  boolean: ["is"],
  option: ["in", "not_in", "is_set", "is_not_set"],
  member: ["in", "not_in", "is_set", "is_not_set"],
  enum: ["in", "not_in"],
  multi: ["in", "not_in", "is_set", "is_not_set"],
};

/** Ops that take no value. */
export const VALUELESS_OPS: readonly ConditionOp[] = ["is_set", "is_not_set"];

export function opLabel(kind: FieldKind, op: ConditionOp): string {
  if (kind === "date") {
    const date: Partial<Record<ConditionOp, string>> = {
      eq: "is on",
      neq: "is not on",
      gt: "is after",
      gte: "is on or after",
      lt: "is before",
      lte: "is on or before",
    };
    if (date[op]) return date[op];
  }
  const labels: Record<ConditionOp, string> = {
    contains: "contains",
    equals: "is exactly",
    eq: "equals",
    neq: "does not equal",
    gt: "is more than",
    gte: "is at least",
    lt: "is less than",
    lte: "is at most",
    is: "is",
    in: "is any of",
    not_in: "is none of",
    is_set: "is set",
    is_not_set: "is not set",
  };
  return labels[op];
}

/** Kinds a report can group totals by. */
export const GROUPABLE_KINDS: readonly FieldKind[] = [
  "text",
  "option",
  "member",
  "enum",
  "boolean",
  "date",
  "multi",
];

export const DATE_BUCKETS = ["day", "month", "year"] as const;
export type DateBucket = (typeof DATE_BUCKETS)[number];

export const MEASURE_FNS = ["count", "sum", "avg", "min", "max"] as const;
export type MeasureFn = (typeof MEASURE_FNS)[number];

/** Whether a measure function takes this kind of field. */
export function measureTakes(fn: MeasureFn, kind: FieldKind): boolean {
  if (fn === "count") return false;
  if (kind === "number" || kind === "count") return true;
  return kind === "date" && (fn === "min" || fn === "max");
}

/** The limits the compiler enforces (migration 20261031000030). */
export const REPORT_LIMITS = {
  rows: 500,
  defaultRows: 100,
  columns: 20,
  groups: 2,
  measures: 6,
  conditions: 10,
  sorts: 3,
  definitionChars: 20_000,
} as const;

// ---------------------------------------------------------------------------------
// Labels and values
// ---------------------------------------------------------------------------------

export type Measure = { fn: MeasureFn; field?: string };

export function measureLabel(
  measure: Measure,
  entity: ReportEntity,
  fields: readonly ReportField[],
): string {
  if (measure.fn === "count")
    return `Number of ${ENTITY_LABELS[entity].plural.toLowerCase()}`;
  const field = measure.field ? findField(fields, measure.field) : undefined;
  const name = field?.label ?? "a field";
  const lower = name.charAt(0).toLowerCase() + name.slice(1);
  const isDate = field?.kind === "date";
  switch (measure.fn) {
    case "sum":
      return `Total ${lower}`;
    case "avg":
      return `Average ${lower}`;
    case "min":
      return isDate ? `Earliest ${lower}` : `Lowest ${lower}`;
    case "max":
      return isDate ? `Latest ${lower}` : `Highest ${lower}`;
  }
}

export const BUCKET_LABELS: Record<DateBucket, string> = {
  day: "by day",
  month: "by month",
  year: "by year",
};

const numberFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
});

/**
 * A value as people read it. Dates are American (src/lib/dates.ts); a month or year bucket
 * reads "October 2026" or "2026"; options read their label; empty reads "None".
 */
export function formatValue(
  value: unknown,
  kind: FieldKind | "measure",
  options: {
    field?: ReportField;
    bucket?: DateBucket | null;
    /** For a measure, the kind of the field it reads. */
    fieldKind?: FieldKind;
  } = {},
): string {
  if (value === null || value === undefined || value === "") return "None";
  const kindOf = kind === "measure" ? (options.fieldKind ?? "number") : kind;
  switch (kindOf) {
    case "number":
    case "count":
      return typeof value === "number"
        ? numberFormat.format(value)
        : String(value);
    case "date": {
      const text = String(value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
      if (options.bucket === "month") return formatMonthYear(text);
      if (options.bucket === "year") return text.slice(0, 4);
      return formatDate(text);
    }
    case "boolean":
      return value === true ? "Yes" : "No";
    case "enum":
    case "option": {
      const label = options.field?.choices?.find((c) => c.value === value);
      return label?.label ?? String(value);
    }
    case "multi": {
      const choices = options.field?.choices;
      if (!choices?.length) return String(value);
      // Custom multi-select values are slugs joined with ", ".
      return String(value)
        .split(", ")
        .map((v) => choices.find((c) => c.value === v)?.label ?? v)
        .join(", ");
    }
    default:
      return String(value);
  }
}

/** The glyph kind for a status value, so it shows as StatusBadge; null when it isn't one. */
export function statusKindOf(
  field: ReportField | undefined,
  value: unknown,
  key: string | null | undefined,
  initiativeStatuses: ReadonlyMap<string, StatusKind>,
  communicationStatuses: ReadonlyMap<string, CommStatusKind>,
): StatusKind | null {
  if (!field?.status || value === null || value === undefined) return null;
  if (field.status === "task")
    return TASK_KIND[value as keyof typeof TASK_KIND] ?? null;
  if (field.status === "communication") {
    const kind =
      field.kind === "enum"
        ? (value as CommStatusKind)
        : key
          ? communicationStatuses.get(key)
          : undefined;
    return kind && kind in COMM_KIND ? COMM_KIND[kind] : null;
  }
  if (field.kind === "enum")
    return (STATUS_KINDS as readonly string[]).includes(String(value))
      ? (value as StatusKind)
      : null;
  return key ? (initiativeStatuses.get(key) ?? null) : null;
}

/** Where a row opens: the record's own page. */
export function recordHref(
  entity: ReportEntity,
  row: { id?: string | null; ref?: string | null },
): string | undefined {
  switch (entity) {
    case "initiatives":
      return row.ref ? `/initiatives/${row.ref}` : undefined;
    case "communications":
      return row.ref ? `/communications/${row.ref}` : undefined;
    case "departments":
      return row.ref ? `/departments/${row.ref}` : undefined;
    case "members":
      return row.id ? `/members/${row.id}` : undefined;
    case "committees":
      return row.id ? `/committees/${row.id}` : undefined;
    default:
      return undefined;
  }
}

/** The field that names a row (it links to the record). */
export const TITLE_FIELD: Record<ReportEntity, string> = {
  initiatives: "title",
  communications: "subject",
  tasks: "title",
  members: "name",
  committees: "name",
  departments: "name",
};

/** The values a condition on this field picks from, or undefined when it has none. */
export function valueChoices(
  field: ReportField,
  sources: Partial<OptionSources>,
): readonly Choice[] | undefined {
  if (field.choices) return field.choices;
  return field.source ? sources[field.source] : undefined;
}

/** The comparisons the builder offers for a field (lists need values to pick from). */
export function opsFor(
  field: ReportField,
  sources: Partial<OptionSources>,
): readonly ConditionOp[] {
  const ops = OPS_BY_KIND[field.kind];
  if (
    (field.kind === "option" ||
      field.kind === "member" ||
      field.kind === "multi") &&
    !valueChoices(field, sources)?.length
  )
    return ops.filter((op) => VALUELESS_OPS.includes(op));
  return ops;
}

/** What a report shows, in order: its columns, or its groupings then measures. */
export function outputsOf(
  definition: {
    entity: ReportEntity;
    mode: "list" | "summary";
    columns?: string[];
    groupBy?: { field: string; bucket?: DateBucket }[];
    measures?: Measure[];
  },
  fields: readonly ReportField[],
): { key: string; label: string }[] {
  if (definition.mode === "list")
    return (definition.columns ?? []).map((id) => ({
      key: id,
      label: findField(fields, id)?.label ?? id,
    }));
  return [
    ...(definition.groupBy ?? []).map((g) => ({
      key: g.field,
      label: `${findField(fields, g.field)?.label ?? g.field}${g.bucket && g.bucket !== "day" ? ` (${BUCKET_LABELS[g.bucket]})` : ""}`,
    })),
    ...(definition.measures ?? []).map((m, i) => ({
      key: `m${i}`,
      label: measureLabel(m, definition.entity, fields),
    })),
  ];
}
