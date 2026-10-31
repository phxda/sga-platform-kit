import { ChatBubbleIcon, EnvelopeClosedIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { COMM_KIND } from "@/lib/communications";
import { formatDate, formatDateShort, todayIso } from "@/lib/dates";
import type { CommunicationItem } from "@/server/queries/directory";

/** Round marker on the timeline rail: an envelope for email, a speech bubble otherwise. */
export function TimelineMarker({ channel }: { channel: string }) {
  const Icon = channel === "Email" ? EnvelopeClosedIcon : ChatBubbleIcon;
  return (
    <span
      aria-hidden="true"
      className="absolute top-0.5 -left-7 inline-flex size-6 items-center justify-center rounded-full border border-line bg-surface text-ink-muted"
    >
      <Icon className="size-3" />
    </span>
  );
}

/** Follow-up state of one communication: glyph plus words, never colour alone. */
function FollowUpState({
  followUp,
  today,
}: {
  followUp: CommunicationItem["followUp"];
  today: string;
}) {
  if (!followUp)
    return <span className="text-caption text-ink-muted">No follow-up</span>;
  if (followUp.status === "done")
    return (
      <StatusBadge
        size="sm"
        bare
        kind="done"
        label={`Follow-up done (was due ${formatDateShort(followUp.dueDate)})`}
      />
    );
  if (followUp.dueDate < today)
    return (
      <StatusBadge
        size="sm"
        bare
        kind="attention"
        label={`Follow-up overdue, due ${formatDateShort(followUp.dueDate)}`}
      />
    );
  return (
    <StatusBadge
      size="sm"
      bare
      kind="planned"
      label={`Follow-up due ${formatDateShort(followUp.dueDate)}`}
    />
  );
}

/**
 * One communication, readable without opening it: date, channel, ID, subject, summary,
 * who is responsible (and the contact when the page is not the contact's), the
 * communication's status and its follow-up state. Links to /communications/COM-….
 */
export function CommunicationEntry({
  item,
  showContact = false,
  today,
}: {
  item: CommunicationItem;
  showContact?: boolean;
  today: string;
}) {
  const href = `/communications/${item.ref}`;
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3 text-table text-ink-muted">
        <span className="font-semibold text-ink tabular-nums">
          {formatDate(item.occurredAt)}
        </span>
        <RecordRef id={item.ref} href={href} />
        <span>{item.channel}</span>
      </div>
      <div className="mt-0.5 flex min-w-0 flex-col gap-1">
        <p className="text-body font-medium text-ink">
          <Link href={href} className="hover:underline">
            {item.subject}
          </Link>
        </p>
        {item.summary && (
          <p className="max-w-[68ch] text-table text-ink">{item.summary}</p>
        )}
        <p className="text-table text-ink-muted">
          <span className="sr-only">Responsible: </span>
          {item.responsible || "No one responsible"}
          {showContact && item.contactName ? ` with ${item.contactName}` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <StatusBadge
            size="sm"
            kind={COMM_KIND[item.statusKind]}
            label={item.statusLabel}
          />
          <FollowUpState followUp={item.followUp} today={today} />
        </div>
      </div>
    </>
  );
}

/**
 * Communications on a vertical rail, newest first. Used on department, contact and
 * initiative pages (initiatives interleave progress updates, using CommunicationEntry).
 */
export function CommunicationTimeline({
  items,
  showContact = false,
  today = todayIso(),
}: {
  items: CommunicationItem[];
  showContact?: boolean;
  today?: string;
}) {
  const sorted = [...items].sort((a, b) =>
    b.occurredAt.localeCompare(a.occurredAt),
  );
  return (
    <ol
      className="relative flex flex-col gap-5 pl-7 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-px before:bg-line"
      data-testid="communication-history"
    >
      {sorted.map((c) => (
        <li key={c.id} className="relative" data-testid="timeline-entry">
          <TimelineMarker channel={c.channel} />
          <CommunicationEntry
            item={c}
            showContact={showContact}
            today={today}
          />
        </li>
      ))}
    </ol>
  );
}
