// The Senator report in My Work (task 6.3, D4): which numbers it shows and how they read.
// The numbers come from public.senator_report_metrics (task 6.1); this file only names them
// and shapes them for the table and the chart. Client-safe: no server imports.

import type { SenatorReportKey } from "@/lib/metrics";

export type ReportRow = { key: SenatorReportKey; label: string };

/** Activity in the period: the table's first block and the chart's bars. */
export const PERIOD_ROWS: readonly ReportRow[] = [
  { key: "led", label: "Initiatives led" },
  { key: "supported", label: "Initiatives supported" },
  { key: "completed", label: "Completed" },
  { key: "discontinued", label: "Discontinued" },
  { key: "progress_updates", label: "Progress updates submitted" },
  { key: "communications_logged", label: "Communications logged" },
  { key: "communications_participated", label: "Communications joined" },
  { key: "followups_completed", label: "Follow-ups completed" },
  { key: "collaborations", label: "Collaborative initiatives" },
];

/** Open right now, whatever the period: the table's second block. */
export const WORKLOAD_ROWS: readonly ReportRow[] = [
  { key: "workload_led", label: "Open initiatives led" },
  { key: "workload_supported", label: "Open initiatives supported" },
  { key: "tasks_outstanding", label: "Outstanding tasks" },
];

/** The bars of the chart: the activity that is a count of work done. */
export const CHART_KEYS: readonly SenatorReportKey[] = [
  "progress_updates",
  "communications_logged",
  "followups_completed",
  "completed",
  "discontinued",
];

/** The chart in words, for its text alternative. */
export function chartDescription(
  bars: readonly { label: string; value: number }[],
): string {
  return `Activity in the period: ${bars.map((b) => `${b.label} ${b.value}`).join(", ")}.`;
}
