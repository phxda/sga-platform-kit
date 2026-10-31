import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";
import { Panel, PanelHeading } from "@/components/ui/panel";
import {
  ACTIVITY_ROWS,
  CHART_ROWS,
  GOAL_ROWS,
  chartDescription,
  formatProgress,
} from "@/lib/committees";
import { formatDate } from "@/lib/dates";
import type { CommitteeReportKey } from "@/lib/metrics";
import type { CommitteeReportMetrics } from "@/server/queries/metrics";

function n(set: CommitteeReportMetrics, key: CommitteeReportKey): number {
  return set.scalars[key]?.value ?? 0;
}

/**
 * Period picker and the Generate button, for the committee's leads and Leadership. The
 * report is computed only when asked for (the button), never on opening the tab.
 */
export function ReportControls({
  picker,
  generateHref,
  generated,
}: {
  picker: ReactNode;
  generateHref: string;
  generated: boolean;
}) {
  return (
    <Panel aria-labelledby="committee-report-controls">
      <PanelHeading id="committee-report-controls">
        Committee report
      </PanelHeading>
      <div className="flex flex-col gap-4 px-4 py-4 sm:px-5">
        <p className="text-table text-ink-muted">
          Choose a period, then generate the report for this committee.
        </p>
        {picker}
        <div>
          <Link href={generateHref} className={buttonClass("primary")}>
            {generated ? "Regenerate report" : "Generate report"}
          </Link>
        </div>
      </div>
    </Panel>
  );
}

/**
 * The committee report (D4) for a period: a bar chart with its text alternative, a table of
 * every measure, progress against the committee's goals and the workload of each current
 * member. Built on public.committee_report_metrics, which refuses anyone but the committee's
 * leads and Leadership. Printing and export come with the reports (task 7.x).
 */
export function CommitteeReport({
  committeeName,
  metrics,
  period,
  members,
}: {
  committeeName: string;
  metrics: CommitteeReportMetrics;
  period: { from: string; to: string };
  members: { id: string; name: string }[];
}) {
  const bars = CHART_ROWS.map((row) => ({
    label: row.label,
    value: n(metrics, row.key),
  }));
  const max = Math.max(1, ...bars.map((b) => b.value));
  const workload = (
    key: "workload_led" | "workload_supported" | "workload_tasks",
    id: string,
  ) => metrics.groups[key]?.[id]?.value ?? 0;

  return (
    <Panel aria-labelledby="committee-report">
      <PanelHeading
        id="committee-report"
        aside={
          <span className="tabular-nums">
            {formatDate(period.from)} to {formatDate(period.to)}
          </span>
        }
      >
        {committeeName} report
      </PanelHeading>
      <div className="flex flex-col gap-6 px-4 py-4 sm:px-5">
        <div className="grid gap-6 lg:grid-cols-2">
          <figure className="flex flex-col gap-3">
            <figcaption className="text-table font-semibold text-ink">
              Activity and goals in the period
            </figcaption>
            <ul
              aria-label={chartDescription(bars)}
              className="flex flex-col gap-3"
              data-testid="report-chart"
            >
              {bars.map((b) => (
                <li key={b.label}>
                  <span className="flex items-baseline justify-between gap-3 text-table">
                    <span className="text-ink">{b.label}</span>
                    <span className="font-semibold text-ink tabular-nums">
                      {b.value}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="mt-1 block h-1.5 rounded-[2px] bg-surface-sunken"
                  >
                    <span
                      className="block h-full rounded-[2px] bg-brand"
                      style={{ width: `${(b.value / max) * 100}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </figure>

          <table
            className="w-full text-left text-table"
            data-testid="report-table"
          >
            <caption className="pb-2 text-left text-table font-semibold text-ink">
              Measures
            </caption>
            <thead>
              <tr className="border-b border-line text-ink-muted">
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  Measure
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  Count
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...ACTIVITY_ROWS, ...GOAL_ROWS].map((row) => (
                <tr key={row.key}>
                  <th scope="row" className="py-1.5 pr-3 font-normal text-ink">
                    {row.label}
                  </th>
                  <td
                    data-testid={`report-${row.key}`}
                    className="py-1.5 text-right font-semibold text-ink tabular-nums"
                  >
                    {n(metrics, row.key)}
                  </td>
                </tr>
              ))}
              <tr>
                <th scope="row" className="py-1.5 pr-3 font-normal text-ink">
                  Progress against goals
                </th>
                <td
                  data-testid="report-goals_progress"
                  className="py-1.5 text-right font-semibold text-ink tabular-nums"
                >
                  {formatProgress(metrics.scalars.goals_progress?.value)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <section
          aria-labelledby="report-workload"
          className="flex flex-col gap-2"
        >
          <h3
            id="report-workload"
            className="font-display text-lead font-semibold text-ink"
          >
            Workload by member
          </h3>
          {members.length === 0 ? (
            <p className="text-table text-ink-muted">
              Current members of this committee appear here with their open
              work.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[26rem] text-left text-table">
                <thead>
                  <tr className="border-b border-line text-ink-muted">
                    <th scope="col" className="py-1.5 pr-3 font-medium">
                      Member
                    </th>
                    <th
                      scope="col"
                      className="py-1.5 pr-3 text-right font-medium"
                    >
                      Leads
                    </th>
                    <th
                      scope="col"
                      className="py-1.5 pr-3 text-right font-medium"
                    >
                      Supports
                    </th>
                    <th scope="col" className="py-1.5 text-right font-medium">
                      Open tasks
                    </th>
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
                      <td className="py-1.5 pr-3 text-right tabular-nums">
                        {workload("workload_led", m.id)}
                      </td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">
                        {workload("workload_supported", m.id)}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        {workload("workload_tasks", m.id)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </Panel>
  );
}
