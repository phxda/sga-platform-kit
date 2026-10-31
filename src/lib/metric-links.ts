// Links from a dashboard number to the list of records it counts (task 6.2). A card or a
// chart segment opens a list with `metric=<key>` (plus `group=<id>` for a grouped metric)
// and the same shared filters, and the list shows exactly the metric's records
// (public.metric_initiatives and siblings), so the number on the card is the length of the
// list it opens. Pure and client-safe.

import { z } from "zod";
import { toSearchParams, type Filters, type ParamsLike } from "@/lib/filters";
import {
  METRICS,
  type GroupedMetricKey,
  type ScalarMetricKey,
} from "@/lib/metrics";

/** Metrics an initiative list can open: scalars (blockers as their initiatives) and groups. */
export const INITIATIVE_LIST_METRICS = [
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
] as const satisfies readonly ScalarMetricKey[];

export const INITIATIVE_GROUP_METRICS = [
  "status_distribution",
  "kind_distribution",
  "outcome_distribution",
  "closed_by_kind",
  "by_committee",
  "by_category",
] as const satisfies readonly GroupedMetricKey[];

export const COMMUNICATION_LIST_METRICS = [
  "communications_active",
  "communications_pending",
] as const satisfies readonly ScalarMetricKey[];

export const TASK_LIST_METRICS = [
  "followups_overdue",
  "followups_overdue_escalated",
  "followups_due_soon",
] as const satisfies readonly ScalarMetricKey[];

export type InitiativeListMetric =
  | (typeof INITIATIVE_LIST_METRICS)[number]
  | (typeof INITIATIVE_GROUP_METRICS)[number];
export type CommunicationListMetric =
  (typeof COMMUNICATION_LIST_METRICS)[number];
export type TaskListMetric = (typeof TASK_LIST_METRICS)[number];
export type ListMetric =
  InitiativeListMetric | CommunicationListMetric | TaskListMetric;

/** Which list opens a metric. */
export type MetricList = "initiatives" | "communications" | "tasks";

export const LIST_PATH: Record<MetricList, string> = {
  initiatives: "/initiatives",
  communications: "/communications",
  // Follow-ups live on the Calendar and Follow-Ups tab.
  tasks: "/calendar",
};

export function listOf(key: ListMetric): MetricList {
  if ((COMMUNICATION_LIST_METRICS as readonly string[]).includes(key))
    return "communications";
  if ((TASK_LIST_METRICS as readonly string[]).includes(key)) return "tasks";
  return "initiatives";
}

export function isGroupMetric(
  key: string,
): key is (typeof INITIATIVE_GROUP_METRICS)[number] {
  return (INITIATIVE_GROUP_METRICS as readonly string[]).includes(key);
}

/** A metric a list shows: the key, and the group for a grouped metric. */
export type MetricLink = { key: ListMetric; group?: string };

function get(params: ParamsLike, name: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(name) ?? undefined;
  const value = params[name];
  return (Array.isArray(value) ? value[0] : value) ?? undefined;
}

/** A group is a uuid (status, outcome, committee, category) or a status kind. */
const groupSchema = z.union([z.guid(), z.string().regex(/^[a-z_]{1,32}$/)]);

/**
 * The metric a list was opened with, when it is one that list can show. Anything else
 * (an unknown key, a group missing or not wanted) is ignored, so a hand-edited link opens the
 * plain list instead of failing.
 */
export function parseMetricParam(
  params: ParamsLike,
  list: MetricList,
): MetricLink | null {
  const key = get(params, "metric")?.trim();
  if (!key) return null;
  const allowed: readonly string[] =
    list === "initiatives"
      ? [...INITIATIVE_LIST_METRICS, ...INITIATIVE_GROUP_METRICS]
      : list === "communications"
        ? COMMUNICATION_LIST_METRICS
        : TASK_LIST_METRICS;
  if (!allowed.includes(key)) return null;
  const metric = key as ListMetric;
  const rawGroup = get(params, "group")?.trim();
  if (isGroupMetric(metric)) {
    const group = groupSchema.safeParse(rawGroup);
    return group.success ? { key: metric, group: group.data } : null;
  }
  return { key: metric };
}

/** The list a metric opens, with the same filters (and any other params, such as `view`). */
export function metricHref(
  link: MetricLink,
  filters: Filters,
  extra: Record<string, string> = {},
): string {
  const params = toSearchParams(filters);
  params.set("metric", link.key);
  if (link.group) params.set("group", link.group);
  for (const [name, value] of Object.entries(extra)) params.set(name, value);
  return `${LIST_PATH[listOf(link.key)]}?${params.toString()}`;
}

/** The same list without the metric: the page's query minus `metric`, `group` and `page`. */
export function withoutMetric(path: string, query: string): string {
  const params = new URLSearchParams(query);
  params.delete("metric");
  params.delete("group");
  params.delete("page");
  const next = params.toString();
  return next ? `${path}?${next}` : path;
}

const GROUP_NOUN: Record<(typeof INITIATIVE_GROUP_METRICS)[number], string> = {
  status_distribution: "Status",
  kind_distribution: "Status",
  outcome_distribution: "Outcome",
  closed_by_kind: "Closed as",
  by_committee: "Committee",
  by_category: "Policy area",
};

/**
 * What a metric list is called: the metric's label, or for a group "Status: In Progress".
 * `groupLabel` names the group (the status, outcome, committee or category).
 */
export function metricLabel(link: MetricLink, groupLabel?: string): string {
  if (isGroupMetric(link.key))
    return `${GROUP_NOUN[link.key]}: ${groupLabel ?? "Unknown"}`;
  if (link.key === "blockers_open") return "Unresolved blockers";
  return METRICS[link.key].label;
}
