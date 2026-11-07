import Link from "next/link";
import type { ReactNode } from "react";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { cx } from "@/lib/cx";
import { formatDate } from "@/lib/dates";

// The pieces every standard report is made of (task 7.1): the Organization, Senator and
// Committee reports, the Senator's own report in My Work and the committee page's report all
// render through these, so the four surfaces read, link and print the same way. Server-safe:
// no hooks. The numbers are given in; nothing here counts records.

/** Where a number opens, given its key and group; undefined when it opens nothing. */
export type LinkFor = (key: string, group?: string) => string | undefined;

/**
 * A report is one bordered panel: heading, the period it covers, and its sections. It
 * stays in one piece on a printed page where it fits.
 */
export function ReportPanel({
  id,
  title,
  period,
  children,
}: {
  id: string;
  title: ReactNode;
  period: { from: string; to: string };
  children: ReactNode;
}) {
  return (
    <Panel aria-labelledby={id} className="print:break-inside-avoid-page">
      <PanelHeading
        id={id}
        aside={
          <span className="tabular-nums">
            {formatDate(period.from)} to {formatDate(period.to)}
          </span>
        }
      >
        {title}
      </PanelHeading>
      <div className="flex flex-col gap-6 px-4 py-4 sm:px-5">{children}</div>
    </Panel>
  );
}

/** A titled part of a report. */
export function ReportSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-col gap-2 print:break-inside-avoid"
    >
      <h3 id={id} className="font-display text-lead font-semibold text-ink">
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * A number that opens the records behind it. Underlined, so a link is never told by color
 * alone; a plain number when it opens nothing.
 */
export function Count({
  href,
  children,
  className,
}: {
  href?: string;
  children: ReactNode;
  className?: string;
}) {
  if (!href) return <>{children}</>;
  return (
    <Link
      href={href}
      className={cx(
        "rounded-control underline decoration-ink-subtle underline-offset-4 hover:decoration-ink",
        className,
      )}
    >
      {children}
    </Link>
  );
}

export type Bar = {
  label: string;
  value: number;
  href?: string;
  /** What the bar's label shows, when more than text (a status badge); `label` is its text. */
  display?: ReactNode;
};

/**
 * Horizontal bars with the numbers beside them. The list carries the whole chart in words
 * (`description`), the bars repeat it by length only, and nothing is told by color alone.
 */
export function BarChart({
  title,
  bars,
  description,
}: {
  title: string;
  bars: readonly Bar[];
  description: string;
}) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="text-table font-semibold text-ink">
        {title}
      </figcaption>
      <ul
        aria-label={description}
        className="flex flex-col gap-3"
        data-testid="report-chart"
      >
        {bars.map((b, i) => (
          <li key={`${i}-${b.label}`}>
            <span className="flex items-baseline justify-between gap-3 text-table">
              <span className="text-ink">{b.display ?? b.label}</span>
              <span className="font-semibold text-ink tabular-nums">
                <Count href={b.href}>{b.value}</Count>
              </span>
            </span>
            <span
              aria-hidden="true"
              className="mt-1 block h-1.5 rounded-[2px] bg-surface-sunken print:border print:border-line-strong"
            >
              <span
                className="block h-full rounded-[2px] bg-brand print:bg-ink"
                style={{ width: `${(b.value / max) * 100}%` }}
              />
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export type Measure = {
  key: string;
  label: string;
  /** A qualifier after the label, such as "(now)". */
  note?: string;
  value: ReactNode;
  href?: string;
  /** `report-<key>` unless given, so a test reads the cell. */
  testId?: string;
};

/** Every measure of a report, one row each: the label as the row header, the number linked. */
export function MeasuresTable({
  caption,
  rows,
  heading = "Count",
  testId = "report-table",
}: {
  caption: string;
  rows: readonly Measure[];
  heading?: string;
  testId?: string;
}) {
  return (
    <table className="w-full text-left text-table" data-testid={testId}>
      <caption className="pb-2 text-left text-table font-semibold text-ink">
        {caption}
      </caption>
      <thead>
        <tr className="border-b border-line text-ink-muted">
          <th scope="col" className="py-1.5 pr-3 font-medium">
            Measure
          </th>
          <th scope="col" className="py-1.5 text-right font-medium">
            {heading}
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((row) => (
          <tr key={row.key}>
            <th scope="row" className="py-1.5 pr-3 font-normal text-ink">
              {row.label}
              {row.note && (
                <span className="text-caption text-ink-muted"> {row.note}</span>
              )}
            </th>
            <td
              data-testid={row.testId ?? `report-${row.key}`}
              className="py-1.5 text-right font-semibold text-ink tabular-nums"
            >
              <Count href={row.href}>{row.value}</Count>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A wide table that scrolls inside itself instead of widening the page. */
export function TableScroll({
  minWidth = "26rem",
  children,
}: {
  minWidth?: string;
  children: ReactNode;
}) {
  return (
    <div className="relative overflow-x-auto print:overflow-visible">
      <table className="w-full text-left text-table" style={{ minWidth }}>
        {children}
      </table>
    </div>
  );
}

/** A column header of a TableScroll. */
export function Th({
  children,
  numeric = false,
  last = false,
}: {
  children: ReactNode;
  numeric?: boolean;
  last?: boolean;
}) {
  return (
    <th
      scope="col"
      className={cx(
        "py-1.5 font-medium",
        !last && "pr-3",
        numeric && "text-right",
      )}
    >
      {children}
    </th>
  );
}

/** A numeric cell of a TableScroll, linked when it has somewhere to open. */
export function Td({
  children,
  href,
  last = false,
}: {
  children: ReactNode;
  href?: string;
  last?: boolean;
}) {
  return (
    <td className={cx("py-1.5 text-right tabular-nums", !last && "pr-3")}>
      <Count href={href}>{children}</Count>
    </td>
  );
}
