import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { EMPTY_FILTERS, toSearchParams } from "@/lib/filters";
import type { CommitteeIndexRow } from "@/server/queries/committees";

/** A link to the initiative list behind one of a committee's numbers (same default period). */
export function initiativesHref(
  committeeId: string,
  metric: "initiatives_in_progress" | "overdue_updates",
): string {
  const params = toSearchParams({ ...EMPTY_FILTERS, committee: [committeeId] });
  params.set("metric", metric);
  return `/initiatives?${params.toString()}`;
}

/**
 * The seven committees and Executive, each with its active and overdue-update counts. A count
 * opens the initiatives it counts (metric lists from task 6.2), so the number and the list
 * always agree.
 */
export function CommitteeIndex({
  rows,
  ledIds,
}: {
  rows: CommitteeIndexRow[];
  ledIds: readonly string[];
}) {
  if (rows.length === 0)
    return (
      <Panel className="mt-5">
        <EmptyState title="No committees yet">
          Committees will appear here once they are set up.
        </EmptyState>
      </Panel>
    );
  return (
    <Panel className="mt-5">
      <ul aria-label="Committee list" className="divide-y divide-line">
        {rows.map((c) => (
          <li
            key={c.id}
            data-testid="committee-row"
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-5"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <Link
                href={`/committees/${c.id}`}
                className="font-medium break-words text-ink-link underline"
              >
                {c.name}
              </Link>
              {ledIds.includes(c.id) && (
                <span className="text-caption text-ink-muted">
                  You lead this committee
                </span>
              )}
            </div>
            <dl className="flex gap-6 text-table">
              <div className="flex flex-row-reverse items-baseline gap-1.5">
                <dt className="text-ink-muted">active</dt>
                <dd className="font-semibold tabular-nums">
                  <Link
                    href={initiativesHref(c.id, "initiatives_in_progress")}
                    data-testid="committee-active"
                    aria-label={`${c.active} active initiatives in ${c.name}`}
                    className="text-ink-link underline"
                  >
                    {c.active}
                  </Link>
                </dd>
              </div>
              <div className="flex flex-row-reverse items-baseline gap-1.5">
                <dt className="text-ink-muted">overdue</dt>
                <dd className="font-semibold tabular-nums">
                  <Link
                    href={initiativesHref(c.id, "overdue_updates")}
                    data-testid="committee-overdue"
                    aria-label={`${c.overdue} overdue updates in ${c.name}`}
                    className="text-ink-link underline"
                  >
                    {c.overdue}
                  </Link>
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
