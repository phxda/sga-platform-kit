import Link from "next/link";
import { cx } from "@/lib/cx";
import { REPORT_LABELS, REPORT_TYPES, type ReportType } from "@/lib/reports";

/** The custom report builder's path (task 7.2). */
export const BUILDER_PATH = "/reports/builder";

/**
 * The report switcher: plain links, so the filters and the open report live in the URL. The
 * standard reports share the filters; the custom builder keeps its own in the report.
 */
export function ReportTabs({
  current,
  query = "",
}: {
  current: ReportType | "custom";
  query?: string;
}) {
  const tabClass = (active: boolean) =>
    cx(
      "rounded-control px-2 py-1.5 text-table font-semibold sm:px-3",
      active
        ? "bg-brand text-on-brand"
        : "text-ink-muted hover:bg-surface-hover hover:text-ink",
    );
  return (
    <nav
      aria-label="Reports"
      className="flex flex-wrap gap-1 print:hidden"
      data-testid="report-tabs"
    >
      {REPORT_TYPES.map((type) => {
        const params = new URLSearchParams(query);
        // A subject belongs to one report: a Senator is not a committee.
        params.delete("subject");
        params.set("report", type);
        const active = type === current;
        return (
          <Link
            key={type}
            href={`/reports?${params.toString()}`}
            aria-current={active ? "page" : undefined}
            className={tabClass(active)}
          >
            {REPORT_LABELS[type]}
          </Link>
        );
      })}
      <Link
        href={BUILDER_PATH}
        aria-current={current === "custom" ? "page" : undefined}
        className={tabClass(current === "custom")}
      >
        Custom
      </Link>
    </nav>
  );
}
