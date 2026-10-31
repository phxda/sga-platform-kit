import Link from "next/link";
import {
  ACTIVITY_ROWS,
  CHART_ROWS,
  GOAL_ROWS,
  chartDescription,
  formatProgress,
} from "@/lib/committees";
import type { CommitteeReportKey } from "@/lib/metrics";
import type { CommitteeReportMetrics } from "@/server/queries/metrics";
import {
  BarChart,
  MeasuresTable,
  ReportPanel,
  ReportSection,
  TableScroll,
  Td,
  Th,
  type LinkFor,
  type Measure,
} from "./report-parts";

function n(set: CommitteeReportMetrics, key: CommitteeReportKey): number {
  return set.scalars[key]?.value ?? 0;
}

/**
 * A committee's report (D4) for a period: a bar chart with its text alternative, a table of
 * every measure, progress against the committee's goals and the workload of each current
 * member. Built on public.committee_report_metrics, which refuses anyone but the committee's
 * leads and Leadership. The one rendering behind the committee page and the Reports tab.
 */
export function CommitteeReport({
  committeeName,
  metrics,
  period,
  members,
  linkFor,
}: {
  committeeName: string;
  metrics: CommitteeReportMetrics;
  period: { from: string; to: string };
  members: { id: string; name: string }[];
  /** Where a number opens its records. */
  linkFor?: LinkFor;
}) {
  const bars = CHART_ROWS.map((row) => ({
    label: row.label,
    value: n(metrics, row.key),
    href: linkFor?.(row.key),
  }));
  const workload = (
    key: "workload_led" | "workload_supported" | "workload_tasks",
    id: string,
  ) => metrics.groups[key]?.[id]?.value ?? 0;

  const rows: Measure[] = [
    ...[...ACTIVITY_ROWS, ...GOAL_ROWS].map((row) => ({
      key: row.key,
      label: row.label,
      value: n(metrics, row.key),
      href: linkFor?.(row.key),
    })),
    {
      key: "goals_progress",
      label: "Progress against goals",
      value: formatProgress(metrics.scalars.goals_progress?.value),
      href: linkFor?.("goals_progress"),
    },
  ];

  return (
    <ReportPanel
      id="committee-report"
      title={`${committeeName} report`}
      period={period}
    >
      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
        <BarChart
          title="Activity and goals in the period"
          bars={bars}
          description={chartDescription(bars)}
        />
        <MeasuresTable caption="Measures" rows={rows} />
      </div>

      <ReportSection id="report-workload" title="Workload by member">
        {members.length === 0 ? (
          <p className="text-table text-ink-muted">
            Current members of this committee appear here with their open work.
          </p>
        ) : (
          <TableScroll minWidth="26rem">
            <thead>
              <tr className="border-b border-line text-ink-muted">
                <Th>Member</Th>
                <Th numeric>Leads</Th>
                <Th numeric>Supports</Th>
                <Th numeric last>
                  Open tasks
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {members.map((m) => (
                <tr key={m.id}>
                  <th scope="row" className="py-1.5 pr-3 font-normal">
                    <Link
                      href={`/members/${m.id}`}
                      className="text-ink hover:underline"
                    >
                      {m.name}
                    </Link>
                  </th>
                  <Td href={linkFor?.("workload_led", m.id)}>
                    {workload("workload_led", m.id)}
                  </Td>
                  <Td href={linkFor?.("workload_supported", m.id)}>
                    {workload("workload_supported", m.id)}
                  </Td>
                  <Td href={linkFor?.("workload_tasks", m.id)} last>
                    {workload("workload_tasks", m.id)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableScroll>
        )}
      </ReportSection>
    </ReportPanel>
  );
}
