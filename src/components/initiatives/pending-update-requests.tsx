import type { ReactNode } from "react";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/dates";
import type { PendingUpdateRequest } from "@/server/queries/update-requests";

export type PendingUpdateRequestRow = PendingUpdateRequest & {
  initiative?: { ref: string; title: string };
};

/**
 * Pending "Request update" asks on an initiative (task 5.3). The requester sees their own
 * request; the owners who can post updates (canEdit) see all of them. A request clears on
 * its own when the next progress update is posted. My Work (task 6.3) renders it for all
 * the member's initiatives at once: a request then carries its `initiative`, which is shown
 * as a link, and `action` adds a button to each row (Post update). Renders nothing when
 * there is nothing to show.
 */
export function PendingUpdateRequests({
  requests,
  viewerId,
  canEdit,
  action,
}: {
  requests: PendingUpdateRequestRow[];
  viewerId: string | null;
  canEdit: boolean;
  action?: (request: PendingUpdateRequestRow) => ReactNode;
}) {
  const shown = requests.filter(
    (r) => canEdit || (viewerId !== null && r.requestedBy === viewerId),
  );
  if (shown.length === 0) return null;
  return (
    <section
      aria-labelledby="pending-update-requests"
      className="rounded-panel border border-line bg-surface px-4 py-4 sm:px-5"
    >
      <h2
        id="pending-update-requests"
        className="mb-3 font-display text-lead font-semibold tracking-[-0.005em] text-ink"
      >
        Update requests
      </h2>
      <ul className="flex flex-col gap-3">
        {shown.map((r) => (
          <li key={r.id} className="flex flex-col gap-1">
            {r.initiative && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-table">
                <RecordRef
                  id={r.initiative.ref}
                  href={`/initiatives/${r.initiative.ref}`}
                />
                <span className="font-medium text-ink">
                  {r.initiative.title}
                </span>
              </p>
            )}
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-table text-ink">
              <span>
                Update requested by {r.requestedByName ?? "a former member"} on{" "}
                {formatDate(r.createdAt)}, pending.
              </span>
              <StatusBadge kind="attention" size="sm" label="Pending" />
            </p>
            {r.message && (
              <p className="text-table text-ink-muted">{r.message}</p>
            )}
            {action && <div className="mt-1">{action(r)}</div>}
          </li>
        ))}
      </ul>
    </section>
  );
}
