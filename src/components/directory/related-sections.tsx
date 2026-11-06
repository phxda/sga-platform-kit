import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { CommunicationTimeline } from "@/components/communications/timeline";
import Link from "next/link";
import { formatDate } from "@/lib/dates";
import type { StatusKind } from "@/lib/status-kinds";
import type {
  CommitmentItem,
  CommunicationItem,
  InitiativeItem,
} from "@/server/queries/directory";

export function CommunicationHistory({
  items,
  total = items.length,
  moreHref,
  showContact = false,
}: {
  items: CommunicationItem[];
  /** The true number of communications; more than `items` when the history is cut short. */
  total?: number;
  /** Where "Show more" goes when `items` is only part of the history. */
  moreHref?: string;
  showContact?: boolean;
}) {
  return (
    <Panel aria-labelledby="history">
      <PanelHeading
        id="history"
        aside={
          items.length < total
            ? `Showing ${items.length} of ${total}`
            : `${total} total`
        }
      >
        Communication history
      </PanelHeading>
      {items.length === 0 ? (
        <EmptyState title="No communications yet">
          Communications with this record will be listed here, newest first.
        </EmptyState>
      ) : (
        <div className="px-4 py-4 sm:px-5">
          {(items.length < total && moreHref) || items.length > 4 ? (
            <p className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-table">
              {items.length < total && moreHref && (
                <Link
                  href={moreHref}
                  scroll={false}
                  className="text-ink-link underline-offset-2 hover:underline"
                >
                  Show more ({total - items.length} older)
                </Link>
              )}
              {items.length > 4 && (
                <a
                  href="#history-latest"
                  className="text-ink-link underline-offset-2 hover:underline"
                >
                  Jump to latest
                </a>
              )}
            </p>
          ) : null}
          <CommunicationTimeline items={items} showContact={showContact} />
          <span id="history-latest" aria-hidden="true" />
        </div>
      )}
    </Panel>
  );
}

export function OutstandingItems({
  commitments,
  questions,
}: {
  commitments: CommitmentItem[];
  questions: CommunicationItem[];
}) {
  const empty = commitments.length === 0 && questions.length === 0;
  return (
    <Panel aria-labelledby="outstanding">
      <PanelHeading id="outstanding">
        Outstanding requests and commitments
      </PanelHeading>
      {empty ? (
        <EmptyState title="Nothing outstanding">
          Open commitments and unanswered questions from communications show
          here.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {commitments.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 px-4 py-3 sm:px-5">
              <p className="text-ink">{c.description}</p>
              <p className="text-caption text-ink-muted">
                {c.party === "sga" ? "SGA committed" : "They committed"}
                {c.dueDate ? `, due ${formatDate(c.dueDate)}` : ""} ·{" "}
                <Link
                  href={`/communications/${c.communicationRef}`}
                  className="text-ink-link underline"
                >
                  {c.communicationRef}
                </Link>
              </p>
            </li>
          ))}
          {questions.map((q) => (
            <li key={q.id} className="flex flex-col gap-1 px-4 py-3 sm:px-5">
              <p className="whitespace-pre-line text-ink">
                {q.questionsRaised}
              </p>
              <p className="text-caption text-ink-muted">
                Open question ·{" "}
                <Link
                  href={`/communications/${q.ref}`}
                  className="text-ink-link underline"
                >
                  {q.ref}
                </Link>
                , {formatDate(q.occurredAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function AssociatedInitiatives({ items }: { items: InitiativeItem[] }) {
  return (
    <Panel aria-labelledby="initiatives">
      <PanelHeading id="initiatives">Associated initiatives</PanelHeading>
      {items.length === 0 ? (
        <EmptyState title="No initiatives linked">
          Initiatives linked here, or to this record&apos;s communications,
          appear in this list.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 sm:px-5"
            >
              <RecordRef id={i.ref} />
              <span className="text-ink">{i.title}</span>
              <StatusBadge
                size="sm"
                kind={i.statusKind as StatusKind}
                label={i.statusLabel}
              />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function NotesPanel({ notes }: { notes: string | null }) {
  return (
    <Panel aria-labelledby="notes">
      <PanelHeading id="notes">Notes</PanelHeading>
      <p className="max-w-[68ch] px-4 py-3 whitespace-pre-line text-ink sm:px-5">
        {notes || <span className="text-ink-subtle">No notes.</span>}
      </p>
    </Panel>
  );
}
