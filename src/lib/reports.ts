// The standard reports (task 7.1, ARCHITECTURE.md section 8): which report is open, what
// each number is called, and the link from a number to the records behind it. Pure and
// client-safe; every number comes from the metrics layer (src/server/queries/metrics.ts),
// nothing here counts records.
//
// A number links to a list of exactly the records it counts. The organization report uses
// the Home Dashboard's `metric=<key>` lists (src/lib/metric-links.ts) where one exists; every
// other number (an average, anything in a Senator or committee report) opens
// /report-records, which reads the same metric function and shows the IDs it returns, so
// the list's length is the number on the report.

import { z } from "zod";
import { ACTIVITY_ROWS, GOAL_ROWS } from "@/lib/committees";
import { toSearchParams, type Filters, type ParamsLike } from "@/lib/filters";
import {
  METRICS,
  SENATOR_COLLABORATION_KEYS,
  SENATOR_REPORT_KEYS,
  COMMITTEE_REPORT_KEYS,
  COMMITTEE_WORKLOAD_KEYS,
  type GroupedMetricKey,
  type MetricEntity,
  type ScalarMetricKey,
} from "@/lib/metrics";
import { PERIOD_ROWS, WORKLOAD_ROWS } from "@/lib/senator-report";
import {
  INITIATIVE_GROUP_METRICS,
  INITIATIVE_LIST_METRICS,
  metricHref,
  type MetricLink,
} from "@/lib/metric-links";

export const REPORT_TYPES = ["organization", "senator", "committee"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const REPORT_LABELS: Record<ReportType, string> = {
  organization: "Organization",
  senator: "Senator",
  committee: "Committee",
};

/** `?report=` as one of the reports; anything else is the organization report. */
export function parseReportType(
  value: string | string[] | undefined,
): ReportType {
  const v = Array.isArray(value) ? value[0] : value;
  return REPORT_TYPES.find((t) => t === v) ?? "organization";
}

/** The path of the records page: one list of the records behind a report number. */
export const RECORDS_PATH = "/report-records";

/** A report number: the report, its metric key, the group for a grouped number, the subject. */
export type RecordsSpec = {
  report: ReportType;
  key: string;
  /** A member id (workload rows), an initiative id (collaboration rows), a kind or a committee. */
  group?: string;
  /** The Senator's member id or the committee's id; none for the organization report. */
  subject?: string;
};

// ---------------------------------------------------------------------------------
// Which records a key counts
// ---------------------------------------------------------------------------------

const SENATOR_ENTITY: Record<
  | (typeof SENATOR_REPORT_KEYS)[number]
  | (typeof SENATOR_COLLABORATION_KEYS)[number],
  MetricEntity
> = {
  led: "initiative",
  supported: "initiative",
  workload_led: "initiative",
  workload_supported: "initiative",
  workload_tasks: "task",
  completed: "initiative",
  discontinued: "initiative",
  communications_logged: "communication",
  communications_participated: "communication",
  followups_completed: "task",
  tasks_outstanding: "task",
  progress_updates: "progress_update",
  collaborations: "initiative",
  collaboration_updates: "progress_update",
  collaboration_communications: "communication",
  collaboration_tasks: "task",
};

const COMMITTEE_ENTITY: Record<
  | (typeof COMMITTEE_REPORT_KEYS)[number]
  | (typeof COMMITTEE_WORKLOAD_KEYS)[number],
  MetricEntity
> = {
  active: "initiative",
  completed: "initiative",
  outstanding: "task",
  cross_committee: "initiative",
  communications: "communication",
  goals_total: "initiative",
  goals_done: "initiative",
  goals_discontinued: "initiative",
  goals_on_track: "initiative",
  goals_at_risk: "initiative",
  goals_progress: "initiative",
  workload_led: "initiative",
  workload_supported: "initiative",
  workload_tasks: "task",
};

/** What a report key's IDs are, or null for a key the report does not have. */
export function recordEntity(
  report: ReportType,
  key: string,
): MetricEntity | null {
  const table: Record<string, MetricEntity> =
    report === "senator"
      ? SENATOR_ENTITY
      : report === "committee"
        ? COMMITTEE_ENTITY
        : Object.fromEntries(
            Object.entries(METRICS).map(([k, info]) => [k, info.entity]),
          );
  return Object.hasOwn(table, key) ? (table[key] ?? null) : null;
}

// ---------------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------------

/** The records page for a report number, with the report's filters. */
export function recordsHref(spec: RecordsSpec, filters: Filters): string {
  const params = toSearchParams(filters);
  params.set("report", spec.report);
  params.set("key", spec.key);
  if (spec.group) params.set("group", spec.group);
  if (spec.subject) params.set("subject", spec.subject);
  return `${RECORDS_PATH}?${params.toString()}`;
}

const groupSchema = z.union([z.guid(), z.string().regex(/^[a-z_]{1,32}$/)]);

/** The number a records link names, or null when the link is not one this report has. */
export function parseRecordsParams(params: ParamsLike): RecordsSpec | null {
  const get = (name: string): string | undefined => {
    if (params instanceof URLSearchParams) return params.get(name) ?? undefined;
    const value = params[name];
    return (Array.isArray(value) ? value[0] : value) ?? undefined;
  };
  const report = get("report");
  if (!REPORT_TYPES.some((t) => t === report)) return null;
  const type = report as ReportType;
  const key = get("key")?.trim();
  if (!key || recordEntity(type, key) === null) return null;
  const group = get("group")?.trim();
  if (group && !groupSchema.safeParse(group).success) return null;
  const subject = get("subject")?.trim();
  if (type !== "organization") {
    if (!subject || !z.guid().safeParse(subject).success) return null;
  }
  return {
    report: type,
    key,
    ...(group ? { group } : {}),
    ...(subject && type !== "organization" ? { subject } : {}),
  };
}

function isInitiativeListMetric(key: string, group?: string): boolean {
  if (group)
    return (INITIATIVE_GROUP_METRICS as readonly string[]).includes(key);
  return (INITIATIVE_LIST_METRICS as readonly string[]).includes(key);
}

/**
 * Where an organization report number opens: the Home Dashboard's list for the metric when
 * there is one (initiatives by status, outcome, committee and so on), else the records page.
 */
export function organizationHref(
  key: ScalarMetricKey | GroupedMetricKey,
  filters: Filters,
  group?: string,
): string {
  if (isInitiativeListMetric(key, group) && key !== "blockers_open")
    return metricHref(
      { key, ...(group ? { group } : {}) } as MetricLink,
      filters,
    );
  return recordsHref(
    { report: "organization", key, ...(group ? { group } : {}) },
    filters,
  );
}

/** A report's period as the filters its links carry (the page's other filters ride along). */
export function periodFilters(
  filters: Filters,
  period: { from: string; to: string },
): Filters {
  return { ...filters, from: period.from, to: period.to };
}

// ---------------------------------------------------------------------------------
// Wording
// ---------------------------------------------------------------------------------

/** The organization report's headline numbers, in order. */
export const ORGANIZATION_ROWS: readonly {
  key: ScalarMetricKey;
  label: string;
}[] = [
  { key: "initiatives_total", label: "Initiatives in the period" },
  { key: "initiatives_created", label: "Created" },
  { key: "initiatives_in_progress", label: "In progress" },
  { key: "initiatives_completed", label: "Completed" },
  { key: "initiatives_discontinued", label: "Abandoned / discontinued" },
  { key: "overdue_updates", label: "Overdue updates" },
];

/** The organization report's chart: what happened in the period. */
export const ORGANIZATION_CHART_KEYS: readonly ScalarMetricKey[] = [
  "initiatives_created",
  "initiatives_completed",
  "initiatives_discontinued",
  "overdue_updates",
];

/** "12.5 days" / "1 day" / "n/a" for an average. */
export function formatDays(value: number | null | undefined): string {
  if (value === null || value === undefined) return "n/a";
  return `${value} ${value === 1 ? "day" : "days"}`;
}

/** The report's period, for the print header and the file name of a print-to-PDF. */
export function reportTitle(
  type: ReportType,
  subjectName: string | null,
): string {
  if (type === "senator")
    return subjectName ? `${subjectName}, Senator report` : "Senator report";
  if (type === "committee")
    return subjectName ? `${subjectName} report` : "Committee report";
  return "Organization report";
}

const EXTRA_LABELS: Record<string, string> = {
  workload_led: "Open initiatives led",
  workload_supported: "Open initiatives supported",
  workload_tasks: "Open tasks",
  collaboration_updates: "Progress updates on a collaborative initiative",
  collaboration_communications: "Communications on a collaborative initiative",
  collaboration_tasks: "Tasks completed on a collaborative initiative",
  goals_progress: "Initiatives done against the committee's goals",
};

/** What a report number is called, for the page that lists its records. */
export function reportKeyLabel(report: ReportType, key: string): string {
  if (EXTRA_LABELS[key] && report !== "organization") return EXTRA_LABELS[key];
  if (report === "senator")
    return (
      [...PERIOD_ROWS, ...WORKLOAD_ROWS].find((r) => r.key === key)?.label ??
      key
    );
  if (report === "committee")
    return (
      [...ACTIVITY_ROWS, ...GOAL_ROWS].find((r) => r.key === key)?.label ?? key
    );
  return (
    ORGANIZATION_ROWS.find((r) => r.key === key)?.label ??
    METRICS[key as keyof typeof METRICS]?.label ??
    key
  );
}
