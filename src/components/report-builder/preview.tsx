"use client";

import Link from "next/link";
import { BarChart, TableScroll, Th } from "@/components/reports/report-parts";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import type { CommStatusKind } from "@/lib/communications";
import { cx } from "@/lib/cx";
import {
  BUCKET_LABELS,
  ENTITY_LABELS,
  findField,
  formatValue,
  measureLabel,
  recordHref,
  statusKindOf,
  TITLE_FIELD,
  type FieldKind,
  type MeasureFn,
  type ReportField,
} from "@/lib/report-builder";
import type { ReportColumn } from "@/lib/schemas/report-definition";
import type { StatusKind } from "@/lib/status-kinds";
import type { PreviewResult } from "@/lib/report-preview";

export type StatusMaps = {
  initiative: ReadonlyMap<string, StatusKind>;
  communication: ReadonlyMap<string, CommStatusKind>;
};

const NUMERIC: readonly string[] = ["number", "count", "measure"];

function columnLabel(
  column: ReportColumn,
  result: PreviewResult,
  fields: readonly ReportField[],
): string {
  if (column.kind === "measure")
    return measureLabel(
      { fn: column.fn as MeasureFn, field: column.field },
      result.entity,
      fields,
    );
  const label = findField(fields, column.key)?.label ?? column.key;
  return column.bucket && column.bucket !== "day"
    ? `${label} (${BUCKET_LABELS[column.bucket]})`
    : label;
}

/** One value as a cell shows it: statuses as StatusBadge, IDs in Plex Mono, dates American. */
function Value({
  column,
  value,
  k,
  fields,
  statuses,
}: {
  column: ReportColumn;
  value: unknown;
  k: string | null | undefined;
  fields: readonly ReportField[];
  statuses: StatusMaps;
}) {
  const field = findField(fields, column.field ?? column.key);
  if (column.kind === "measure")
    return (
      <>
        {formatValue(value, "measure", {
          fieldKind:
            column.fn === "count" ? "count" : (column.fieldKind as FieldKind),
        })}
      </>
    );
  const status = statusKindOf(
    field,
    value,
    k,
    statuses.initiative,
    statuses.communication,
  );
  const text = formatValue(value, column.kind as FieldKind, {
    field,
    bucket: column.bucket ?? null,
  });
  if (status) return <StatusBadge kind={status} label={text} size="sm" />;
  return <>{text}</>;
}

/** The report as a table or a bar chart, with a line on what it covers. */
export function ReportPreview({
  result,
  title,
  fields,
  statuses,
  display,
}: {
  result: PreviewResult;
  title: string;
  fields: readonly ReportField[];
  statuses: StatusMaps;
  display: { kind: "table" | "bar"; measure?: number };
}) {
  const noun = ENTITY_LABELS[result.entity].plural.toLowerCase();
  if (result.rows.length === 0)
    return (
      <EmptyState title={`No ${noun} match`}>
        Widen the period, clear a filter or remove a condition to see {noun}{" "}
        here.
      </EmptyState>
    );

  const groups = result.columns.filter((c) => c.kind !== "measure");
  const summary = result.mode === "summary";
  const chartIndex = groups.length + (display.measure ?? 0);
  const chartColumn = result.columns[chartIndex];
  const chartable =
    summary &&
    display.kind === "bar" &&
    groups.length > 0 &&
    chartColumn?.kind === "measure" &&
    chartColumn.fieldKind !== "date";

  const shownLine = (
    <p className="text-caption text-ink-muted" data-testid="report-count">
      {result.total > result.rows.length
        ? `Showing the first ${result.rows.length} of ${result.total} ${summary ? "groups" : noun}. Raise "Rows to show" to see more.`
        : `${result.total} ${summary ? (result.total === 1 ? "group" : "groups") : result.total === 1 ? ENTITY_LABELS[result.entity].singular : noun}.`}
    </p>
  );

  if (chartable && chartColumn) {
    const measureName = columnLabel(chartColumn, result, fields);
    const groupName = groups
      .map((g) => columnLabel(g, result, fields))
      .join(" and ");
    const bars = result.rows.map((row) => {
      const parts = groups.map((g, i) => {
        const field = findField(fields, g.key);
        const text = formatValue(row.v[i], g.kind as FieldKind, {
          field,
          bucket: g.bucket ?? null,
        });
        const status = statusKindOf(
          field,
          row.v[i],
          row.k[i],
          statuses.initiative,
          statuses.communication,
        );
        return { text, status };
      });
      return {
        label: parts.map((p) => p.text).join(" · "),
        value: Number(row.v[chartIndex] ?? 0),
        display: parts.some((p) => p.status) ? (
          <span className="inline-flex flex-wrap items-center gap-x-1.5">
            {parts.map((p, i) => (
              <span key={i} className="inline-flex items-center gap-1.5">
                {i > 0 && <span aria-hidden="true">·</span>}
                {p.status ? (
                  <StatusBadge kind={p.status} label={p.text} size="sm" bare />
                ) : (
                  p.text
                )}
              </span>
            ))}
          </span>
        ) : undefined,
      };
    });
    const description = `${measureName} by ${groupName.toLowerCase()}: ${bars
      .map((b) => `${b.label}, ${formatValue(b.value, "measure")}`)
      .join("; ")}.`;
    return (
      <div className="flex flex-col gap-3">
        <BarChart
          title={`${measureName} by ${groupName.toLowerCase()}`}
          bars={bars}
          description={description}
        />
        {shownLine}
      </div>
    );
  }

  const columns = result.columns;
  const titleIndex = summary
    ? -1
    : columns.findIndex((c) => c.key === TITLE_FIELD[result.entity]);
  return (
    <div className="flex flex-col gap-3">
      <TableScroll minWidth={`${Math.max(18, columns.length * 8)}rem`}>
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr className="border-b border-line text-ink-muted">
            {columns.map((c, i) => (
              <Th
                key={c.key}
                numeric={NUMERIC.includes(c.kind)}
                last={i === columns.length - 1}
              >
                {columnLabel(c, result, fields)}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {result.rows.map((row, r) => (
            <tr key={row.id ?? `${row.k.join("|")}-${r}`}>
              {columns.map((c, i) => {
                const last = i === columns.length - 1;
                const numeric = NUMERIC.includes(c.kind);
                const value = row.v[i];
                const href =
                  i === titleIndex ? recordHref(result.entity, row) : undefined;
                const content =
                  c.key === "ref" && typeof value === "string" ? (
                    <RecordRef
                      id={value}
                      href={recordHref(result.entity, row)}
                    />
                  ) : href ? (
                    <Link
                      href={href}
                      className="rounded-control text-ink-link hover:underline"
                    >
                      {formatValue(value, "text")}
                    </Link>
                  ) : (
                    <Value
                      column={c}
                      value={value}
                      k={row.k[i]}
                      fields={fields}
                      statuses={statuses}
                    />
                  );
                const Cell = i === 0 ? "th" : "td";
                return (
                  <Cell
                    key={c.key}
                    scope={i === 0 ? "row" : undefined}
                    className={cx(
                      "py-1.5 align-top font-normal",
                      !last && "pr-3",
                      numeric ? "text-right tabular-nums" : "text-ink",
                      numeric && "font-semibold text-ink",
                    )}
                  >
                    {content}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </TableScroll>
      {shownLine}
    </div>
  );
}
