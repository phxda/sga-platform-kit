import Link from "next/link";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { cx } from "@/lib/cx";
import { percentOf } from "@/lib/dashboard";
import type { Filters } from "@/lib/filters";
import { metricHref } from "@/lib/metric-links";
import { STATUS_KIND_CLASSES, type StatusKind } from "@/lib/status-kinds";

export type StatusSlice = {
  id: string;
  label: string;
  kind: StatusKind;
  count: number;
};

/**
 * Initiatives in the period by status: a labeled horizontal stacked bar, then the same
 * numbers as a list with each status's glyph and label (the bar's text alternative, and
 * nothing is told by color alone). Each status opens the initiatives it counts.
 */
export function StatusChart({
  slices,
  filters,
}: {
  slices: StatusSlice[];
  filters: Filters;
}) {
  const total = slices.reduce((sum, s) => sum + s.count, 0);
  const counted = slices.filter((s) => s.count > 0);
  return (
    <Panel aria-labelledby="status-chart">
      <PanelHeading
        id="status-chart"
        aside={
          <span className="tabular-nums">
            {total} {total === 1 ? "initiative" : "initiatives"}
          </span>
        }
      >
        By status
      </PanelHeading>
      <div className="px-4 py-4 sm:px-5">
        <div
          role="img"
          aria-label={
            counted.length
              ? `Initiatives by status: ${counted.map((s) => `${s.label} ${s.count}`).join(", ")}`
              : "No initiatives in this period"
          }
          className="flex h-3 w-full gap-[2px] overflow-hidden rounded-[2px] bg-surface-sunken"
        >
          {counted.map((s) => (
            <span
              key={s.id}
              style={{ flexGrow: s.count }}
              className={cx("h-full", STATUS_KIND_CLASSES[s.kind].fill)}
            />
          ))}
        </div>
        <ul className="mt-4 flex flex-col" data-testid="status-legend">
          {slices.map((s) => {
            const content = (
              <>
                <StatusBadge kind={s.kind} label={s.label} bare />
                {/* Spaces between the cells keep the link's visible text readable as
                    words, so its accessible name can contain it (WCAG 2.5.3). */}{" "}
                <span className="text-right text-table font-semibold text-ink tabular-nums">
                  {s.count}
                </span>{" "}
                <span className="text-right text-table text-ink-muted tabular-nums">
                  {`${percentOf(s.count, total)}%`}
                </span>
              </>
            );
            const row =
              "-mx-2 grid grid-cols-[1fr_auto_3rem] items-center gap-3 rounded-control px-2 py-1.5";
            return (
              <li key={s.id}>
                {s.count > 0 ? (
                  <Link
                    href={metricHref(
                      { key: "status_distribution", group: s.id },
                      filters,
                    )}
                    aria-label={`${s.label}: ${s.count} ${percentOf(s.count, total)}% of initiatives`}
                    className={cx(row, "hover:bg-surface-hover")}
                  >
                    {content}
                  </Link>
                ) : (
                  <div className={row}>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}

export type OutcomeSlice = { id: string; label: string; count: number };

/**
 * Initiatives closed in the period by outcome, recorded separately from status. Each
 * outcome opens the initiatives it counts.
 */
export function OutcomeChart({
  slices,
  filters,
}: {
  slices: OutcomeSlice[];
  filters: Filters;
}) {
  const total = slices.reduce((sum, o) => sum + o.count, 0);
  const max = Math.max(1, ...slices.map((o) => o.count));
  return (
    <Panel aria-labelledby="outcome-chart">
      <PanelHeading
        id="outcome-chart"
        aside={<span className="tabular-nums">{total} closed</span>}
      >
        Outcomes
      </PanelHeading>
      {slices.length === 0 ? (
        <p className="px-4 py-4 text-table text-ink-muted sm:px-5">
          Outcomes appear here as initiatives are completed or abandoned.
        </p>
      ) : (
        <ul
          className="flex flex-col gap-3 px-4 py-4 sm:px-5"
          data-testid="outcome-legend"
        >
          {slices.map((o) => {
            const content = (
              <>
                <span className="flex items-baseline justify-between gap-3 text-table">
                  <span className="text-ink group-hover:underline">
                    {o.label}
                  </span>
                  <span className="font-semibold text-ink tabular-nums">
                    {o.count}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="mt-1 block h-1.5 rounded-[2px] bg-surface-sunken"
                >
                  <span
                    className="block h-full rounded-[2px] bg-brand"
                    style={{ width: `${(o.count / max) * 100}%` }}
                  />
                </span>
              </>
            );
            return (
              <li key={o.id}>
                {o.count > 0 ? (
                  <Link
                    href={metricHref(
                      { key: "outcome_distribution", group: o.id },
                      filters,
                    )}
                    className="group block rounded-control"
                  >
                    {content}
                  </Link>
                ) : (
                  <div>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="border-t border-line px-4 py-3 text-caption text-ink-muted sm:px-5">
        Outcome is recorded separately from status. A completed initiative can
        still be unsuccessful.
      </p>
    </Panel>
  );
}
