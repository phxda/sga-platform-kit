import "server-only";
import { z } from "zod";
import { customFieldFiltersSchema } from "@/lib/custom-fields/filters";
import { EMPTY_FILTERS, filtersToJson } from "@/lib/filters";
import {
  dashboardCardRowSchema,
  METRIC_KEYS,
  metricRowSchema,
  toDashboardCards,
  toMetricSet,
  type CommitteeReportKey,
  type CommitteeWorkloadKey,
  type DashboardCards,
  type GroupedMetricKey,
  type MetricSet,
  type MetricValue,
  type ScalarMetricKey,
  type SenatorCollaborationKey,
  type SenatorReportKey,
} from "@/lib/metrics";
import { filtersSchema } from "@/lib/schemas/filters";
import { createClient } from "@/lib/supabase/server";

// Reads for the metrics layer (task 6.1, ARCHITECTURE.md section 8). Each function calls
// one SQL function under the caller's session: they are security invoker, so row security
// decides which records are counted and no number includes a record the caller cannot
// read. Parameters are validated here (ids with z.guid(): the demo seed's ids are valid
// Postgres uuids but not RFC 4122 variants).

/** Custom field filters per entity: the p_custom of filter_initiatives / filter_communications. */
export const metricCustomSchema = z
  .object({
    initiative: customFieldFiltersSchema.optional(),
    communication: customFieldFiltersSchema.optional(),
  })
  .default({});

const nowSchema = z.iso.datetime({ offset: true }).optional();

export const metricsParamsSchema = z.object({
  filters: filtersSchema.default(EMPTY_FILTERS),
  custom: metricCustomSchema,
  /** Only these metrics; all of them when omitted. */
  keys: z.array(z.enum(METRIC_KEYS)).min(1).optional(),
  /** A fixed clock ("today", overdue); now when omitted. */
  now: nowSchema,
});
export type MetricsParams = z.input<typeof metricsParamsSchema>;

export const dashboardParamsSchema = metricsParamsSchema.omit({ keys: true });
export type DashboardParams = z.input<typeof dashboardParamsSchema>;

export const senatorReportParamsSchema = z.object({
  memberId: z.guid(),
  filters: filtersSchema.default(EMPTY_FILTERS),
  now: nowSchema,
});
export type SenatorReportParams = z.input<typeof senatorReportParamsSchema>;

export const committeeReportParamsSchema = z.object({
  committeeId: z.guid(),
  filters: filtersSchema.default(EMPTY_FILTERS),
  now: nowSchema,
});
export type CommitteeReportParams = z.input<typeof committeeReportParamsSchema>;

export const periodSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine((p) => p.from <= p.to, "A period ends on or after its start.");

export type OrganizationMetrics = MetricSet<ScalarMetricKey, GroupedMetricKey>;

/** Organization-wide metrics (public.metrics): the dashboard, Needs attention, org reports. */
export async function getMetrics(
  params: MetricsParams = {},
): Promise<OrganizationMetrics> {
  const p = metricsParamsSchema.parse(params);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("metrics", {
    p_filters: filtersToJson(p.filters),
    p_custom: p.custom,
    ...(p.keys ? { p_keys: p.keys } : {}),
    ...(p.now ? { p_now: p.now } : {}),
  });
  if (error) throw error;
  return toMetricSet(z.array(metricRowSchema).parse(data ?? []));
}

/**
 * The IDs one metric counts for the filters: what a list opened with `metric=<key>` shows,
 * so its length equals the card's count.
 */
export async function getMetricIds(
  key: ScalarMetricKey,
  params: Omit<MetricsParams, "keys"> = {},
): Promise<MetricValue> {
  const set = await getMetrics({ ...params, keys: [key] });
  return set.scalars[key] ?? { value: 0, ids: [] };
}

/** The dashboard's cards with the previous period's values (public.dashboard_cards). */
export async function getDashboardCards(
  params: DashboardParams = {},
): Promise<DashboardCards> {
  const p = dashboardParamsSchema.parse(params);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dashboard_cards", {
    p_filters: filtersToJson(p.filters),
    p_custom: p.custom,
    ...(p.now ? { p_now: p.now } : {}),
  });
  if (error) throw error;
  return toDashboardCards(z.array(dashboardCardRowSchema).parse(data ?? []));
}

export type SenatorReportMetrics = MetricSet<
  SenatorReportKey,
  SenatorCollaborationKey
>;

/** The Senator report's numbers for one member (public.senator_report_metrics, D4). */
export async function getSenatorReportMetrics(
  params: SenatorReportParams,
): Promise<SenatorReportMetrics> {
  const p = senatorReportParamsSchema.parse(params);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("senator_report_metrics", {
    p_member: p.memberId,
    p_filters: filtersToJson(p.filters),
    ...(p.now ? { p_now: p.now } : {}),
  });
  if (error) throw error;
  return toMetricSet(z.array(metricRowSchema).parse(data ?? []));
}

export type CommitteeReportMetrics = MetricSet<
  CommitteeReportKey,
  CommitteeWorkloadKey
>;

/** The committee report's numbers (public.committee_report_metrics, D4). */
export async function getCommitteeReportMetrics(
  params: CommitteeReportParams,
): Promise<CommitteeReportMetrics> {
  const p = committeeReportParamsSchema.parse(params);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("committee_report_metrics", {
    p_committee: p.committeeId,
    p_filters: filtersToJson(p.filters),
    ...(p.now ? { p_now: p.now } : {}),
  });
  if (error) throw error;
  return toMetricSet(z.array(metricRowSchema).parse(data ?? []));
}

/** The period "change vs previous" compares with (public.previous_period, section 7). */
export async function getPreviousPeriod(
  period: z.input<typeof periodSchema>,
): Promise<{ from: string; to: string }> {
  const p = periodSchema.parse(period);
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("previous_period", { p_from: p.from, p_to: p.to })
    .single();
  if (error) throw error;
  return { from: data.period_from, to: data.period_to };
}
