import Link from "next/link";
import { OutcomeBadge, StatusBadge } from "@/components/ui/status-badge";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { formatDate } from "@/lib/dates";
import type { SenatorReportKey } from "@/lib/metrics";
import {
  CHART_KEYS,
  chartDescription,
  PERIOD_ROWS,
  WORKLOAD_ROWS,
} from "@/lib/senator-report";
import type { SenatorReportMetrics } from "@/server/queries/metrics";
import type { ReportInitiative } from "@/server/queries/my-work";
import type { ReactNode } from "react";

function n(set: SenatorReportMetrics, key: SenatorReportKey): number {
  return set.scalars[key]?.value ?? 0;
}

/**
 * The member's own Senator report (D4): their numbers for the period as a bar chart with
 * its text alternative, a table of every measure, and the initiatives behind the completed,
 * discontinued and collaboration rows. Built on public.senator_report_metrics, so it counts
 * only what the member can read. Printing and export come with the reports (task 7.x).
 */
export function SenatorReport({
  metrics,
  initiatives,
  period,
  picker,
}: {
  metrics: SenatorReportMetrics;
  initiatives: Map<string, ReportInitiative>;
  period: { from: string; to: string };
  picker: ReactNode;
}) {
  const label = (key: SenatorReportKey) =>
    PERIOD_ROWS.find((r) => r.key === key)?.label ?? key;
  const bars = CHART_KEYS.map((key) => ({
    label: label(key),
    value: n(metrics, key),
  }));
  const max = Math.max(1, ...bars.map((b) => b.value));

  const closed = [
    ...(metrics.scalars.completed?.ids ?? []).map((id) => ({
      id,
      result: "Completed" as const,
    })),
    ...(metrics.scalars.discontinued?.ids ?? []).map((id) => ({
      id,
      result: "Discontinued" as const,
    })),
  ];
  const collaborations = metrics.scalars.collaborations?.ids ?? [];

  return (
    <Panel aria-labelledby="senator-report">
      <PanelHeading
        id="senator-report"
        aside={
          <span className="tabular-nums">
            {formatDate(period.from)} to {formatDate(period.to)}
          </span>
        }
      >
        Senator report
      </PanelHeading>
      <div className="flex flex-col gap-6 px-4 py-4 sm:px-5">
        {picker}

        <div className="grid gap-6 lg:grid-cols-2">
          <figure className="flex flex-col gap-3">
            <figcaption className="text-table font-semibold text-ink">
              Activity in the period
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
              Your numbers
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
              {[...PERIOD_ROWS, ...WORKLOAD_ROWS].map((row) => (
                <tr key={row.key}>
                  <th scope="row" className="py-1.5 pr-3 font-normal text-ink">
                    {row.label}
                    {WORKLOAD_ROWS.includes(row) && (
                      <span className="text-caption text-ink-muted">
                        {" "}
                        (now)
                      </span>
                    )}
                  </th>
                  <td className="py-1.5 text-right font-semibold text-ink tabular-nums">
                    {n(metrics, row.key)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section
          aria-labelledby="report-closed"
          className="flex flex-col gap-2"
        >
          <h3
            id="report-closed"
            className="font-display text-lead font-semibold text-ink"
          >
            Completed and discontinued
          </h3>
          {closed.length === 0 ? (
            <p className="text-table text-ink-muted">
              Nothing you led or supported closed in this period.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {closed.map(({ id, result }) => {
                const i = initiatives.get(id);
                return (
                  <li key={id} className="flex flex-col gap-1 py-2">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {i ? (
                        <>
                          <RecordRef
                            id={i.ref}
                            href={`/initiatives/${i.ref}`}
                          />
                          <Link
                            href={`/initiatives/${i.ref}`}
                            className="font-medium text-ink hover:underline"
                          >
                            {i.title}
                          </Link>
                        </>
                      ) : (
                        <span className="text-ink-muted">An initiative</span>
                      )}
                      <StatusBadge
                        kind={result === "Completed" ? "done" : "discontinued"}
                        label={result}
                        size="sm"
                      />
                      <OutcomeBadge outcome={i?.outcome} size="sm" />
                    </p>
                    {i?.outcomeExplanation && (
                      <p className="text-table text-ink-muted">
                        {result === "Discontinued" ? "Reason: " : ""}
                        {i.outcomeExplanation}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="report-collaborations"
          className="flex flex-col gap-2"
        >
          <h3
            id="report-collaborations"
            className="font-display text-lead font-semibold text-ink"
          >
            Collaborative initiatives
          </h3>
          {collaborations.length === 0 ? (
            <p className="text-table text-ink-muted">
              Initiatives you share with other owners appear here with your part
              in them.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left text-table">
                <thead>
                  <tr className="border-b border-line text-ink-muted">
                    <th scope="col" className="py-1.5 pr-3 font-medium">
                      Initiative
                    </th>
                    <th
                      scope="col"
                      className="py-1.5 pr-3 text-right font-medium"
                    >
                      Updates
                    </th>
                    <th
                      scope="col"
                      className="py-1.5 pr-3 text-right font-medium"
                    >
                      Communications
                    </th>
                    <th scope="col" className="py-1.5 text-right font-medium">
                      Tasks done
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {collaborations.map((id) => {
                    const i = initiatives.get(id);
                    const g = (
                      key:
                        | "collaboration_updates"
                        | "collaboration_communications"
                        | "collaboration_tasks",
                    ) => metrics.groups[key]?.[id]?.value ?? 0;
                    return (
                      <tr key={id}>
                        <th scope="row" className="py-1.5 pr-3 font-normal">
                          {i ? (
                            <Link
                              href={`/initiatives/${i.ref}`}
                              className="text-ink hover:underline"
                            >
                              <span className="font-mono text-caption text-ink-muted">
                                {i.ref}
                              </span>{" "}
                              {i.title}
                            </Link>
                          ) : (
                            "An initiative"
                          )}
                        </th>
                        <td className="py-1.5 pr-3 text-right tabular-nums">
                          {g("collaboration_updates")}
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">
                          {g("collaboration_communications")}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">
                          {g("collaboration_tasks")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </Panel>
  );
}
