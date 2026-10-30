import {
  ChatBubbleIcon,
  EnvelopeClosedIcon,
  PersonIcon,
} from "@radix-ui/react-icons";
import { COMM_KIND } from "@/lib/communications";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "next/link";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import type { ChangeLine } from "@/lib/changelog";
import { formatDateShort, formatDateTime } from "@/lib/dates";
import type { StatusKind } from "@/lib/status-kinds";
import type { CommunicationItem } from "@/server/queries/directory";

export type UpdateEntry = {
  id: string;
  body: string;
  createdAt: string;
  authorName: string | null;
  /** Set when the update changed the status. */
  status: { label: string; kind: StatusKind } | null;
};

type Entry =
  | { kind: "update"; at: string; update: UpdateEntry }
  | { kind: "communication"; at: string; communication: CommunicationItem };

function Marker({ entry }: { entry: Entry }) {
  const Icon =
    entry.kind === "update"
      ? PersonIcon
      : entry.communication.channel === "Email"
        ? EnvelopeClosedIcon
        : ChatBubbleIcon;
  return (
    <span
      aria-hidden="true"
      className="absolute top-0.5 -left-7 inline-flex size-6 items-center justify-center rounded-full border border-line bg-surface text-ink-muted"
    >
      <Icon className="size-3" />
    </span>
  );
}

function Timeline({ entries, empty }: { entries: Entry[]; empty: string }) {
  if (entries.length === 0)
    return <p className="text-table text-ink-muted">{empty}</p>;
  return (
    <ol className="relative flex flex-col gap-5 pl-7 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-px before:bg-line">
      {entries.map((entry) => (
        <li
          key={`${entry.kind}:${entry.kind === "update" ? entry.update.id : entry.communication.id}`}
          className="relative"
          data-testid={`activity-${entry.kind}`}
        >
          <Marker entry={entry} />
          <div className="flex flex-wrap items-baseline gap-x-3 text-table text-ink-muted">
            <span className="font-semibold text-ink tabular-nums">
              {formatDateShort(entry.at)}
            </span>
            {entry.kind === "communication" ? (
              <>
                <RecordRef
                  id={entry.communication.ref}
                  href={`/communications/${entry.communication.ref}`}
                />
                <span>{entry.communication.channel}</span>
              </>
            ) : (
              <span>Progress update</span>
            )}
          </div>
          {entry.kind === "communication" ? (
            <div className="mt-0.5 flex flex-col gap-1">
              <p className="text-body font-medium text-ink">
                <Link
                  href={`/communications/${entry.communication.ref}`}
                  className="hover:underline"
                >
                  {entry.communication.subject}
                </Link>
              </p>
              <p className="text-table text-ink-muted">
                {[
                  entry.communication.responsible,
                  entry.communication.contactName,
                ]
                  .filter(Boolean)
                  .join(" with ")}
              </p>
              <span>
                <StatusBadge
                  size="sm"
                  bare
                  kind={COMM_KIND[entry.communication.statusKind]}
                  label={entry.communication.statusLabel}
                />
              </span>
            </div>
          ) : (
            <div className="mt-0.5">
              {entry.update.status && (
                <p className="flex flex-wrap items-center gap-2 text-table font-medium text-ink">
                  Status changed to
                  <StatusBadge
                    size="sm"
                    kind={entry.update.status.kind}
                    label={entry.update.status.label}
                  />
                </p>
              )}
              <p className="mt-1 max-w-[68ch] text-body whitespace-pre-line text-ink">
                {entry.update.body}
              </p>
              <p className="text-table text-ink-muted">
                {entry.update.authorName ?? "A former member"},{" "}
                {formatDateTime(entry.update.createdAt)}
              </p>
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

function Changelog({ changes }: { changes: ChangeLine[] }) {
  if (changes.length === 0)
    return (
      <EmptyState title="No changes yet">
        Every change to this initiative&apos;s fields and owners is listed here,
        with who made it and when.
      </EmptyState>
    );
  return (
    <ul
      className="divide-y divide-line rounded-panel border border-line bg-surface"
      data-testid="changelog"
    >
      {changes.map((c) => (
        <li
          key={c.id}
          className="flex flex-col gap-x-4 px-4 py-2 text-table sm:flex-row"
        >
          <span className="shrink-0 text-ink-muted tabular-nums sm:w-32">
            {formatDateTime(c.occurredAt)}
          </span>
          <span className="min-w-0 text-ink">
            {c.actor} {c.change}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Activity: progress updates and linked communications on one timeline, newest first,
 * plus the changelog from the audit log in plain language.
 */
export function Activity({
  updates,
  communications,
  changes,
}: {
  updates: UpdateEntry[];
  communications: CommunicationItem[];
  changes: ChangeLine[];
}) {
  const updateEntries: Entry[] = updates.map((u) => ({
    kind: "update",
    at: u.createdAt,
    update: u,
  }));
  const commEntries: Entry[] = communications.map((c) => ({
    kind: "communication",
    at: c.occurredAt,
    communication: c,
  }));
  const all = [...updateEntries, ...commEntries].sort((a, b) =>
    b.at.localeCompare(a.at),
  );
  return (
    <section aria-labelledby="activity">
      <h2
        id="activity"
        className="mb-2 font-display text-lead font-semibold tracking-[-0.005em] text-ink"
      >
        Activity
      </h2>
      <Tabs
        label="Activity"
        items={[
          {
            value: "all",
            label: "All",
            content: (
              <Timeline
                entries={all}
                empty="Progress updates and linked communications will appear here, newest first."
              />
            ),
          },
          {
            value: "updates",
            label: "Updates",
            content: (
              <Timeline
                entries={updateEntries}
                empty="No progress updates yet. Post the first one above."
              />
            ),
          },
          {
            value: "communications",
            label: "Communications",
            content: (
              <Timeline
                entries={commEntries}
                empty="No communications are linked yet. Link them under Linked communications and initiatives."
              />
            ),
          },
          {
            value: "changelog",
            label: "Changelog",
            content: <Changelog changes={changes} />,
          },
        ]}
      />
    </section>
  );
}
