import Link from "next/link";
import { RecordRef } from "@/components/ui/record-ref";
import { OutcomeBadge, StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/dates";
import type {
  InitiativeListRow,
  InitiativeStatusOption,
} from "@/server/queries/initiative-list";

/**
 * Everyone's completed and abandoned initiatives, newest first, with the outcome and the
 * reason. A plain list: it is read, not worked on.
 */
export function RecentlyCompleted({
  rows,
  statuses,
}: {
  rows: InitiativeListRow[];
  statuses: InitiativeStatusOption[];
}) {
  const statusById = new Map(statuses.map((s) => [s.id, s]));
  return (
    <ul data-testid="completed-list">
      {rows.map((row) => {
        const status = statusById.get(row.statusId);
        return (
          <li
            key={row.id}
            data-testid="completed-row"
            className="flex flex-col gap-1.5 border-b border-line px-4 py-3 last:border-b-0 sm:px-5"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <RecordRef id={row.ref} />
              <Link
                href={`/initiatives/${row.ref}`}
                className="text-body font-semibold text-ink-link underline-offset-2 hover:underline"
              >
                {row.title}
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-table text-ink-muted">
              {status && (
                <StatusBadge
                  kind={status.kind}
                  label={status.label}
                  size="sm"
                />
              )}
              <OutcomeBadge outcome={row.outcome} size="sm" />
              {row.closedAt && (
                <span className="tabular-nums">
                  Closed {formatDate(row.closedAt)}
                </span>
              )}
              <span>
                {row.leads.length ? row.leads.join(", ") : "No lead assigned"}
              </span>
            </div>
            {row.outcomeExplanation && (
              <p className="max-w-[68ch] text-table text-ink">
                {row.outcomeExplanation}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
