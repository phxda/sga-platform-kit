import Link from "next/link";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { COMM_KIND } from "@/lib/communications";
import { formatDateShort } from "@/lib/dates";
import type { CommunicationListRow } from "@/server/queries/communications";

/** The member's latest communications (logged by them, or with them as a participant). */
export function RecentCommunications({
  rows,
  statusOf,
  title = "Recent communications",
  href = "/communications",
  emptyText = "Communications you log or take part in appear here.",
}: {
  rows: CommunicationListRow[];
  /** Heading, link target and empty text; My Work's wording by default. */
  title?: string;
  href?: string;
  emptyText?: string;
  /** The status label and kind of a communication status id. */
  statusOf: (
    id: string,
  ) => { label: string; kind: keyof typeof COMM_KIND } | null;
}) {
  return (
    <Panel aria-labelledby="recent-communications">
      <PanelHeading
        id="recent-communications"
        aside={
          <Link
            href={href}
            className="font-medium text-ink-link hover:underline"
          >
            Open log
          </Link>
        }
      >
        {title}
      </PanelHeading>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-table text-ink-muted sm:px-5">
          {emptyText}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((c) => {
            const status = statusOf(c.statusId);
            return (
              <li
                key={c.id}
                className="flex flex-col gap-1 px-4 py-3 hover:bg-surface-hover sm:px-5"
              >
                <Link
                  href={`/communications/${c.ref}`}
                  className="text-body leading-snug font-medium break-words text-ink hover:underline"
                >
                  {c.subject}
                </Link>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-table text-ink-muted">
                  <RecordRef id={c.ref} />
                  <span>{formatDateShort(c.occurredAt)}</span>
                  <span>
                    {c.contactName}
                    {c.departmentName ? `, ${c.departmentName}` : ""}
                  </span>
                </p>
                {status && (
                  <div>
                    <StatusBadge
                      kind={COMM_KIND[status.kind]}
                      label={status.label}
                      size="sm"
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
