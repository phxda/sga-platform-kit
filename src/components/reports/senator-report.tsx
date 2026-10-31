import Link from "next/link";
import type { ReactNode } from "react";
import { OutcomeBadge, StatusBadge } from "@/components/ui/status-badge";
import { RecordRef } from "@/components/ui/record-ref";
import type { SenatorReportKey } from "@/lib/metrics";
import {
  CHART_KEYS,
  chartDescription,
  PERIOD_ROWS,
  WORKLOAD_ROWS,
} from "@/lib/senator-report";
import type { SenatorReportMetrics } from "@/server/queries/metrics";
import type { ReportInitiative } from "@/server/queries/my-work";
import {
  BarChart,
  MeasuresTable,
  ReportPanel,
  ReportSection,
  Td,
  TableScroll,
  Th,
  type LinkFor,
  type Measure,
} from "./report-parts";

function n(set: SenatorReportMetrics, key: SenatorReportKey): number {
  return set.scalars[key]?.value ?? 0;
}

/**
 * A Senator's report (D4) for a period: their numbers as a bar chart with its text
 * alternative, a table of every measure (led and supported always separate), and the
 * initiatives behind the completed, discontinued and collaboration rows. Built on
 * public.senator_report_metrics, so it counts only what the viewer can read. The one
 * rendering behind My Work (a Senator's own report, `subject` null) and the Reports tab
 * (Leadership choosing any Senator).
 */
export function SenatorReport({
  metrics,
  initiatives,
  period,
  picker,
  subject = null,
  linkFor,
}: {
  metrics: SenatorReportMetrics;
  initiatives: Map<string, ReportInitiative>;
  period: { from: string; to: string };
  /** The period picker, on the surface that has one. */
  picker?: ReactNode;
  /** Whose report this is; null is the signed-in Senator's own. */
  subject?: { name: string } | null;
  /** Where a number opens its records. */
  linkFor?: LinkFor;
}) {
  const who = subject ? subject.name : "you";
  const label = (key: SenatorReportKey) =>
    PERIOD_ROWS.find((r) => r.key === key)?.label ?? key;
  const bars = CHART_KEYS.map((key) => ({
    label: label(key),
    value: n(metrics, key),
    href: linkFor?.(key),
  }));

  const rows: Measure[] = [...PERIOD_ROWS, ...WORKLOAD_ROWS].map((row) => ({
    key: row.key,
    label: row.label,
    note: WORKLOAD_ROWS.includes(row) ? "(now)" : undefined,
    value: n(metrics, row.key),
    href: linkFor?.(row.key),
  }));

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
    <ReportPanel
      id="senator-report"
      title={subject ? `${subject.name}, Senator report` : "Senator report"}
      period={period}
    >
      {picker}

      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
        <BarChart
          title="Activity in the period"
          bars={bars}
          description={chartDescription(bars)}
        />
        <MeasuresTable
          caption={subject ? "Numbers" : "Your numbers"}
          rows={rows}
        />
      </div>

      <ReportSection id="report-closed" title="Completed and discontinued">
        {closed.length === 0 ? (
          <p className="text-table text-ink-muted">
            {subject
              ? `Nothing ${who} led or supported closed in this period.`
              : "Nothing you led or supported closed in this period."}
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
                        <RecordRef id={i.ref} href={`/initiatives/${i.ref}`} />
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
      </ReportSection>

      <ReportSection
        id="report-collaborations"
        title="Collaborative initiatives"
      >
        {collaborations.length === 0 ? (
          <p className="text-table text-ink-muted">
            {subject
              ? `Initiatives ${who} shares with other owners appear here with their part in them.`
              : "Initiatives you share with other owners appear here with your part in them."}
          </p>
        ) : (
          <TableScroll minWidth="28rem">
            <thead>
              <tr className="border-b border-line text-ink-muted">
                <Th>Initiative</Th>
                <Th numeric>Updates</Th>
                <Th numeric>Communications</Th>
                <Th numeric last>
                  Tasks done
                </Th>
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
                    <Td href={linkFor?.("collaboration_updates", id)}>
                      {g("collaboration_updates")}
                    </Td>
                    <Td href={linkFor?.("collaboration_communications", id)}>
                      {g("collaboration_communications")}
                    </Td>
                    <Td href={linkFor?.("collaboration_tasks", id)} last>
                      {g("collaboration_tasks")}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </TableScroll>
        )}
      </ReportSection>
    </ReportPanel>
  );
}
