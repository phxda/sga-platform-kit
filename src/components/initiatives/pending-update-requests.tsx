import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/dates";
import type { PendingUpdateRequest } from "@/server/queries/update-requests";

/**
 * Pending "Request update" asks on an initiative (task 5.3). The requester sees their own
 * request; the owners who can post updates (canEdit) see all of them. A request clears on
 * its own when the next progress update is posted. Task 6.3 renders this in My Work too.
 * Renders nothing when there is nothing to show.
 */
export function PendingUpdateRequests({
  requests,
  viewerId,
  canEdit,
}: {
  requests: PendingUpdateRequest[];
  viewerId: string | null;
  canEdit: boolean;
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
          </li>
        ))}
      </ul>
    </section>
  );
}
