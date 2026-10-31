// The metrics layer (task 6.1, ARCHITECTURE.md section 8), client-safe side: metric keys,
// what each one counts and which records its IDs are, the dashboard's card and Needs
// attention lists, and the shapes the SQL functions return. The numbers themselves are
// computed in SQL (public.metrics, public.dashboard_cards, public.senator_report_metrics,
// public.committee_report_metrics) and read through src/server/queries/metrics.ts.
//
// Every metric is a value plus the IDs of the records it counts, so a card's count is
// always the length of the list it opens (`metric=<key>` on a list shows exactly `ids`).

import { z } from "zod";
import { STATUS_KINDS, type StatusKind } from "@/lib/status-kinds";

/** Which records a metric's IDs are. */
export type MetricEntity =
  "initiative" | "communication" | "task" | "blocker" | "progress_update";

/** Organization-wide metrics with one value (public.metrics, group_key null). */
export const SCALAR_METRIC_KEYS = [
  "initiatives_total",
  "initiatives_in_progress",
  "initiatives_completed",
  "initiatives_discontinued",
  "initiatives_created",
  "roadblocks",
  "overdue_updates",
  "overdue_updates_escalated",
  "unowned",
  "blockers_open",
  "avg_days_to_close",
  "communications_active",
  "communications_pending",
  "followups_overdue",
  "followups_overdue_escalated",
  "followups_due_soon",
] as const;
export type ScalarMetricKey = (typeof SCALAR_METRIC_KEYS)[number];

/** Organization-wide metrics with one row per group (public.metrics, group_key set). */
export const GROUPED_METRIC_KEYS = [
  "status_distribution",
  "kind_distribution",
  "outcome_distribution",
  "closed_by_kind",
  "avg_days_to_close_by_kind",
  "by_committee",
  "by_category",
] as const;
export type GroupedMetricKey = (typeof GROUPED_METRIC_KEYS)[number];

export const METRIC_KEYS = [
  ...SCALAR_METRIC_KEYS,
  ...GROUPED_METRIC_KEYS,
] as const;
export type MetricKey = ScalarMetricKey | GroupedMetricKey;

type MetricInfo = {
  /** How the dashboard or a report names it. */
  label: string;
  /** Which records `ids` holds. */
  entity: MetricEntity;
  /** What a group_key is, for grouped metrics. */
  group?: "status" | "kind" | "outcome" | "committee" | "category";
  /** An average (days), not a count: value is not the length of ids. */
  average?: true;
};

export const METRICS: Record<MetricKey, MetricInfo> = {
  initiatives_total: {
    label: "Total initiatives in period",
    entity: "initiative",
  },
  initiatives_in_progress: { label: "In progress", entity: "initiative" },
  initiatives_completed: { label: "Completed", entity: "initiative" },
  initiatives_discontinued: {
    label: "Abandoned / discontinued",
    entity: "initiative",
  },
  initiatives_created: { label: "Created", entity: "initiative" },
  roadblocks: {
    label: "Roadblocks needing Exec attention",
    entity: "initiative",
  },
  overdue_updates: { label: "Overdue updates", entity: "initiative" },
  overdue_updates_escalated: {
    label: "Overdue updates, escalated",
    entity: "initiative",
  },
  unowned: { label: "Without owners", entity: "initiative" },
  blockers_open: { label: "Unresolved blockers", entity: "blocker" },
  avg_days_to_close: {
    label: "Average time to close",
    entity: "initiative",
    average: true,
  },
  communications_active: {
    label: "Active communications",
    entity: "communication",
  },
  communications_pending: {
    label: "Pending departmental responses",
    entity: "communication",
  },
  followups_overdue: { label: "Overdue follow-ups", entity: "task" },
  followups_overdue_escalated: {
    label: "Overdue follow-ups, escalated",
    entity: "task",
  },
  followups_due_soon: { label: "Follow-ups due soon", entity: "task" },
  status_distribution: {
    label: "Status distribution",
    entity: "initiative",
    group: "status",
  },
  kind_distribution: {
    label: "Status distribution by kind",
    entity: "initiative",
    group: "kind",
  },
  outcome_distribution: {
    label: "Outcome distribution",
    entity: "initiative",
    group: "outcome",
  },
  closed_by_kind: {
    label: "Closed by kind",
    entity: "initiative",
    group: "kind",
  },
  avg_days_to_close_by_kind: {
    label: "Average time to close by kind",
    entity: "initiative",
    group: "kind",
    average: true,
  },
  by_committee: {
    label: "By committee",
    entity: "initiative",
    group: "committee",
  },
  by_category: {
    label: "By policy area",
    entity: "initiative",
    group: "category",
  },
};

/**
 * The dashboard's seven cards in order (ARCHITECTURE.md 8). The communications card shows
 * pending responses as its second number.
 */
export const DASHBOARD_CARD_KEYS = [
  "initiatives_total",
  "initiatives_in_progress",
  "initiatives_completed",
  "roadblocks",
  "overdue_updates",
  "communications_active",
  "followups_overdue",
] as const satisfies readonly ScalarMetricKey[];
export type DashboardCardKey = (typeof DASHBOARD_CARD_KEYS)[number];

/** Every row public.dashboard_cards returns: the cards plus the secondary number. */
export const DASHBOARD_ROW_KEYS = [
  "initiatives_total",
  "initiatives_in_progress",
  "initiatives_completed",
  "roadblocks",
  "overdue_updates",
  "communications_active",
  "communications_pending",
  "followups_overdue",
] as const satisfies readonly ScalarMetricKey[];
export type DashboardRowKey = (typeof DASHBOARD_ROW_KEYS)[number];

/** The spec's five "Needs attention" groups, in order. */
export const NEEDS_ATTENTION_KEYS = [
  "overdue_updates",
  "blockers_open",
  "communications_pending",
  "followups_overdue",
  "unowned",
] as const satisfies readonly ScalarMetricKey[];

/** The escalation marks for Needs attention: key → the subset that has escalated (D6). */
export const ESCALATED_KEYS = {
  overdue_updates: "overdue_updates_escalated",
  followups_overdue: "followups_overdue_escalated",
} as const satisfies Partial<Record<ScalarMetricKey, ScalarMetricKey>>;

/** Senator report keys (public.senator_report_metrics). */
export const SENATOR_REPORT_KEYS = [
  "led",
  "supported",
  "workload_led",
  "workload_supported",
  "workload_tasks",
  "completed",
  "discontinued",
  "communications_logged",
  "communications_participated",
  "followups_completed",
  "tasks_outstanding",
  "progress_updates",
  "collaborations",
] as const;
export type SenatorReportKey = (typeof SENATOR_REPORT_KEYS)[number];

/** Per-collaboration rows of the Senator report (group_key = initiative id). */
export const SENATOR_COLLABORATION_KEYS = [
  "collaboration_updates",
  "collaboration_communications",
  "collaboration_tasks",
] as const;
export type SenatorCollaborationKey =
  (typeof SENATOR_COLLABORATION_KEYS)[number];

/** Committee report keys (public.committee_report_metrics). */
export const COMMITTEE_REPORT_KEYS = [
  "active",
  "completed",
  "outstanding",
  "cross_committee",
  "communications",
  "goals_total",
  "goals_done",
  "goals_discontinued",
  "goals_on_track",
  "goals_at_risk",
  "goals_progress",
] as const;
export type CommitteeReportKey = (typeof COMMITTEE_REPORT_KEYS)[number];

/** Per-member workload rows of the committee report (group_key = member id). */
export const COMMITTEE_WORKLOAD_KEYS = [
  "workload_led",
  "workload_supported",
  "workload_tasks",
] as const;
export type CommitteeWorkloadKey = (typeof COMMITTEE_WORKLOAD_KEYS)[number];

// ---------------------------------------------------------------------------------
// Rows from SQL
// ---------------------------------------------------------------------------------

/** PostgREST sends numeric as a JSON number; accept a numeric string too. */
const numeric = z
  .union([z.number(), z.string()])
  .nullable()
  .transform((v) => (v === null ? null : Number(v)));

export const metricRowSchema = z.object({
  key: z.string(),
  group_key: z.string().nullable(),
  value: numeric,
  ids: z.array(z.guid()),
});
export type MetricRow = z.infer<typeof metricRowSchema>;

export const dashboardCardRowSchema = z.object({
  key: z.string(),
  value: numeric,
  ids: z.array(z.guid()),
  previous_value: numeric,
  previous_from: z.iso.date(),
  previous_to: z.iso.date(),
});

/** A metric's number and the IDs of the records it counts. */
export type MetricValue = { value: number | null; ids: string[] };

export const EMPTY_METRIC: MetricValue = { value: 0, ids: [] };

/** Rows → { key: value } for scalars and { key: { group: value } } for grouped rows. */
export type MetricSet<S extends string, G extends string = never> = {
  scalars: Partial<Record<S, MetricValue>>;
  groups: Partial<Record<G, Record<string, MetricValue>>>;
};

export function toMetricSet<S extends string, G extends string = never>(
  rows: readonly MetricRow[],
): MetricSet<S, G> {
  const set: MetricSet<S, G> = { scalars: {}, groups: {} };
  for (const row of rows) {
    const entry: MetricValue = { value: row.value, ids: row.ids };
    if (row.group_key === null) {
      set.scalars[row.key as S] = entry;
    } else {
      const groups = (set.groups[row.key as G] ??= {});
      groups[row.group_key] = entry;
    }
  }
  return set;
}

export type DashboardCard = MetricValue & {
  key: DashboardRowKey;
  label: string;
  previous: number | null;
  change: Change;
};

export type DashboardCards = {
  cards: DashboardCard[];
  previousPeriod: { from: string; to: string };
};

/** Change vs. the previous period. */
export type Change = {
  delta: number | null;
  direction: "up" | "down" | "same" | "none";
};

export function changeVs(
  current: number | null,
  previous: number | null,
): Change {
  if (current === null || previous === null)
    return { delta: null, direction: "none" };
  const delta = Math.round((current - previous) * 10) / 10;
  return {
    delta,
    direction: delta > 0 ? "up" : delta < 0 ? "down" : "same",
  };
}

export function toDashboardCards(
  rows: readonly z.infer<typeof dashboardCardRowSchema>[],
): DashboardCards {
  const cards = rows
    .filter((r): r is typeof r & { key: DashboardRowKey } =>
      (DASHBOARD_ROW_KEYS as readonly string[]).includes(r.key),
    )
    .map((r) => ({
      key: r.key,
      label: METRICS[r.key].label,
      value: r.value,
      ids: r.ids,
      previous: r.previous_value,
      change: changeVs(r.value, r.previous_value),
    }));
  const first = rows[0];
  return {
    cards,
    previousPeriod: first
      ? { from: first.previous_from, to: first.previous_to }
      : { from: "", to: "" },
  };
}

/** Whether a key is a status kind (the group_key of kind-grouped metrics). */
export function isStatusKind(value: string): value is StatusKind {
  return (STATUS_KINDS as readonly string[]).includes(value);
}

/** Whether `key` is a metric a list can open with `metric=<key>`. */
export function isListMetric(key: string): key is ScalarMetricKey {
  return (
    (SCALAR_METRIC_KEYS as readonly string[]).includes(key) &&
    !METRICS[key as ScalarMetricKey].average
  );
}
