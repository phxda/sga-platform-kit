import Link from "next/link";

/**
 * Above a list opened from a dashboard number (`metric=<key>`): says which number the list
 * is, so its length is read as that count, and links back to the full list.
 */
export function MetricBanner({
  label,
  count,
  noun,
  clearHref,
  clearLabel,
}: {
  /** The number's name as the dashboard shows it, e.g. "Overdue updates". */
  label: string;
  count: number;
  /** Singular and plural record names. */
  noun: [string, string];
  clearHref: string;
  clearLabel: string;
}) {
  return (
    <div
      data-testid="metric-banner"
      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-panel border border-line bg-surface-sunken px-4 py-2.5 text-table"
    >
      <p className="text-ink">
        From the Home Dashboard: <span className="font-semibold">{label}</span>,{" "}
        <span className="tabular-nums">{count}</span>{" "}
        {count === 1 ? noun[0] : noun[1]} for these filters.
      </p>
      <Link
        href={clearHref}
        className="font-semibold text-ink-link hover:underline"
      >
        {clearLabel}
      </Link>
    </div>
  );
}
