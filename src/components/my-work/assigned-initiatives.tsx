import Link from "next/link";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { noUpdateFor } from "@/lib/dashboard";
import { formatDateShort } from "@/lib/dates";
import { ROLE_LABELS, type AssignedRole } from "@/lib/my-work";
import type { StatusKind } from "@/lib/status-kinds";
import { PostUpdateButton } from "./post-update-button";

export type AssignedInitiative = {
  id: string;
  ref: string;
  title: string;
  status: { label: string; kind: StatusKind } | null;
  role: AssignedRole;
  targetDate: string;
  lastUpdateAt: string;
  /** No progress update for as long as Settings allows (metric `overdue_updates`). */
  updateOverdue: boolean;
  /** Whether this person may post an update on it. */
  canEdit: boolean;
};

/**
 * The open initiatives this member leads, supports or started, most pressing first: ones
 * overdue for an update lead, with "Post update" beside them.
 */
export function AssignedInitiatives({
  rows,
  today,
}: {
  rows: AssignedInitiative[];
  today: string;
}) {
  return (
    <Panel aria-labelledby="assigned-initiatives">
      <PanelHeading
        id="assigned-initiatives"
        aside={<span className="tabular-nums">{rows.length} open</span>}
      >
        Assigned initiatives
      </PanelHeading>
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-table text-ink-muted sm:px-5">
          Initiatives you lead, support or start appear here while they are
          open.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((i) => (
            <li
              key={i.id}
              data-testid="assigned-initiative"
              className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <Link
                  href={`/initiatives/${i.ref}`}
                  className="text-body leading-snug font-medium break-words text-ink hover:underline"
                >
                  {i.title}
                </Link>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-table text-ink-muted">
                  <RecordRef id={i.ref} />
                  <span>{ROLE_LABELS[i.role]}</span>
                  <span>Target {formatDateShort(i.targetDate)}</span>
                </p>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {i.status && (
                    <StatusBadge
                      kind={i.status.kind}
                      label={i.status.label}
                      size="sm"
                    />
                  )}
                  {i.updateOverdue && (
                    <span className="inline-flex items-center gap-2">
                      <StatusBadge
                        kind="attention"
                        label="Update overdue"
                        size="sm"
                      />
                      <span className="text-caption text-ink-muted">
                        {noUpdateFor(i.lastUpdateAt, today)}
                      </span>
                    </span>
                  )}
                </p>
              </div>
              {i.canEdit && <PostUpdateButton reference={i.ref} />}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
