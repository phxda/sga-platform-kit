import type { ReactNode } from "react";
import { StatusBadge } from "@/components/ui/status-badge";
import { percentOf } from "@/lib/dashboard";
import type { Filters } from "@/lib/filters";
import {
  ORGANIZATION_CHART_KEYS,
  ORGANIZATION_ROWS,
  formatDays,
  organizationHref,
} from "@/lib/reports";
import {
  METRICS,
  type GroupedMetricKey,
  type ScalarMetricKey,
} from "@/lib/metrics";
import { STATUS_KINDS, type StatusKind } from "@/lib/status-kinds";
import type { OrganizationMetrics } from "@/server/queries/metrics";
import { chartDescription } from "@/lib/senator-report";
import {
  BarChart,
  Count,
  MeasuresTable,
  ReportPanel,
  ReportSection,
  TableScroll,
  Th,
  type Measure,
} from "./report-parts";

export type OrganizationReportOptions = {
  statuses: { id: string; label: string; kind: StatusKind }[];
  outcomes: { id: string; label: string }[];
  committees: { id: string; name: string }[];
  categories: { id: string; label: string }[];
};

type Row = {
  id: string;
  label: ReactNode;
  value: number;
  href?: string;
  detail?: string;
};

/** A grouped metric as a table: label, a linked count, then its share or a second figure. */
function GroupTable({
  caption,
  heading,
  rows,
  detailHeading,
  total: given,
  testId,
}: {
  caption: string;
  heading: string;
  rows: Row[];
  /** A second figure per row instead of the share of the total. */
  detailHeading?: string;
  /** What a share is of; the rows' sum when not given. */
  total?: number;
  testId: string;
}) {
  const total = given ?? rows.reduce((sum, r) => sum + r.value, 0);
  return (
    <TableScroll minWidth="20rem">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-line text-ink-muted">
          <Th>{heading}</Th>
          <Th numeric>Initiatives</Th>
          <Th numeric last>
            {detailHeading ?? "Share"}
          </Th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line" data-testid={testId}>
        {rows.map((r) => (
          <tr key={r.id}>
            <th scope="row" className="py-1.5 pr-3 font-normal text-ink">
              {r.label}
            </th>
            <td
              className="py-1.5 pr-3 text-right font-semibold text-ink tabular-nums"
              data-group={r.id}
            >
              <Count href={r.href}>{r.value}</Count>
            </td>
            <td className="py-1.5 text-right text-ink-muted tabular-nums">
              {detailHeading
                ? (r.detail ?? "")
                : total > 0
                  ? `${percentOf(r.value, total)}%`
                  : ""}
            </td>
          </tr>
        ))}
      </tbody>
    </TableScroll>
  );
}

/**
 * The organization report (task 7.1): the portfolio by status and kind; what was created,
 * completed and abandoned in the period; how closed initiatives finished (by kind and by
 * outcome); the portfolio by committee and by policy area; overdue updates; and the
 * average time from start to close. Every number is a row of public.metrics, the function
 * behind the Home Dashboard's cards, and opens the list of the records it counts.
 */
export function OrganizationReport({
  metrics,
  options,
  filters,
  period,
}: {
  metrics: OrganizationMetrics;
  options: OrganizationReportOptions;
  filters: Filters;
  period: { from: string; to: string };
}) {
  const scalar = (key: ScalarMetricKey) => metrics.scalars[key]?.value ?? 0;
  const href = (key: ScalarMetricKey | GroupedMetricKey, group?: string) =>
    organizationHref(key, filters, group);
  const group = (key: GroupedMetricKey) => metrics.groups[key] ?? {};

  const bars = ORGANIZATION_CHART_KEYS.map((key) => ({
    label: METRICS[key].label,
    value: scalar(key),
    href: href(key),
  }));

  const avg = metrics.scalars.avg_days_to_close?.value ?? null;
  const avgByKind = group("avg_days_to_close_by_kind");
  const closedByKind = group("closed_by_kind");
  const rows: Measure[] = [
    ...ORGANIZATION_ROWS.map((row) => ({
      key: row.key,
      label: row.label,
      value: scalar(row.key),
      href: href(row.key),
    })),
    {
      key: "avg_days_to_close",
      label: "Average time from start to close",
      value: formatDays(avg),
      href: avg === null ? undefined : href("avg_days_to_close"),
    },
  ];

  // Portfolio by status, grouped under its kind: the glyph and label say both.
  const byStatus = group("status_distribution");
  const kindOrder = new Map(STATUS_KINDS.map((k, i) => [k, i]));
  const statusRows: Row[] = [...options.statuses]
    .sort(
      (a, b) =>
        (kindOrder.get(a.kind) ?? 0) - (kindOrder.get(b.kind) ?? 0) ||
        a.label.localeCompare(b.label),
    )
    .map((s) => ({
      id: s.id,
      label: <StatusBadge kind={s.kind} label={s.label} bare />,
      value: byStatus[s.id]?.value ?? 0,
      href: href("status_distribution", s.id),
    }));

  const byKind = group("kind_distribution");
  const kindRows: Row[] = STATUS_KINDS.map((kind) => ({
    id: kind,
    label: <StatusBadge kind={kind} bare />,
    value: byKind[kind]?.value ?? 0,
    href: href("kind_distribution", kind),
  }));

  const closedRows: Row[] = (["done", "discontinued"] as const).map((kind) => ({
    id: kind,
    label: <StatusBadge kind={kind} bare />,
    value: closedByKind[kind]?.value ?? 0,
    href: href("closed_by_kind", kind),
    detail: formatDays(avgByKind[kind]?.value ?? null),
  }));

  const byOutcome = group("outcome_distribution");
  const outcomeRows: Row[] = [
    ...options.outcomes.map((o) => ({
      id: o.id,
      label: o.label,
      value: byOutcome[o.id]?.value ?? 0,
      href: href("outcome_distribution", o.id),
    })),
    // An archived outcome still counts while closed initiatives carry it.
    ...Object.entries(byOutcome)
      .filter(([id]) => !options.outcomes.some((o) => o.id === id))
      .map(([id, v]) => ({
        id,
        label: "Archived outcome",
        value: v.value ?? 0,
        href: href("outcome_distribution", id),
      })),
  ];

  const byCommittee = group("by_committee");
  const committeeRows: Row[] = options.committees.map((c) => ({
    id: c.id,
    label: c.name,
    value: byCommittee[c.id]?.value ?? 0,
    href: href("by_committee", c.id),
  }));

  const byCategory = group("by_category");
  const categoryRows: Row[] = options.categories.map((c) => ({
    id: c.id,
    label: c.label,
    value: byCategory[c.id]?.value ?? 0,
    href: href("by_category", c.id),
  }));

  return (
    <ReportPanel
      id="organization-report"
      title="Organization report"
      period={period}
    >
      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
        <BarChart
          title="Activity in the period"
          bars={bars}
          description={chartDescription(bars)}
        />
        <MeasuresTable caption="The portfolio in numbers" rows={rows} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
        <ReportSection id="report-by-status" title="Portfolio by status">
          <GroupTable
            caption="Initiatives in the period by status"
            heading="Status"
            rows={statusRows}
            total={scalar("initiatives_total")}
            testId="report-status-rows"
          />
        </ReportSection>
        <ReportSection id="report-by-kind" title="Portfolio by kind">
          <GroupTable
            caption="Initiatives in the period by status kind"
            heading="Kind"
            rows={kindRows}
            total={scalar("initiatives_total")}
            testId="report-kind-rows"
          />
        </ReportSection>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
        <ReportSection id="report-completion" title="Completion">
          <GroupTable
            caption="Initiatives closed in the period, by how they closed"
            heading="Closed as"
            detailHeading="Average time to close"
            rows={closedRows}
            testId="report-closed-rows"
          />
        </ReportSection>
        <ReportSection id="report-outcomes" title="Outcomes">
          {outcomeRows.length === 0 ? (
            <p className="text-table text-ink-muted">
              Outcomes appear here as initiatives are completed or abandoned.
            </p>
          ) : (
            <GroupTable
              caption="Initiatives closed in the period, by outcome"
              heading="Outcome"
              rows={outcomeRows}
              testId="report-outcome-rows"
            />
          )}
        </ReportSection>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
        <ReportSection id="report-by-committee" title="By committee">
          <GroupTable
            caption="Initiatives in the period by committee"
            heading="Committee"
            rows={committeeRows}
            total={scalar("initiatives_total")}
            testId="report-committee-rows"
          />
          <p className="text-caption text-ink-muted">
            An initiative counts under every committee it belongs to.
          </p>
        </ReportSection>
        <ReportSection id="report-by-category" title="By policy area">
          <GroupTable
            caption="Initiatives in the period by policy area"
            heading="Policy area"
            rows={categoryRows}
            total={scalar("initiatives_total")}
            testId="report-category-rows"
          />
        </ReportSection>
      </div>
    </ReportPanel>
  );
}
