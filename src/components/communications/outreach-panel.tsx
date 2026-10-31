"use client";

import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { PersonChip } from "@/components/ui/avatar";
import { RecordRef } from "@/components/ui/record-ref";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate, formatDateShort } from "@/lib/dates";
import type { OutreachBrief } from "@/lib/schemas/outreach";
import { loadOutreachBrief } from "@/server/actions/outreach";

// "Before you reach out" (task 3.12): what SGA already knows about a person or department,
// so nobody sends a duplicate or awkward message. One presentational panel
// (OutreachPanel) is used by the contact and department pages, which pass the brief they
// loaded on the server, and by the log form (OutreachPanelLoader), which fetches it the
// moment a contact or department is chosen and shows a skeleton until it arrives.

const sectionClass =
  "rounded-panel border border-line bg-surface-sunken px-4 py-3.5 sm:px-5";

function Row({
  label,
  children,
  testId,
}: {
  label: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <div
      className="flex flex-col gap-0.5 sm:grid sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-3"
      data-testid={testId}
    >
      <dt className="text-table text-ink-muted">{label}</dt>
      <dd className="min-w-0 text-table text-ink">{children}</dd>
    </div>
  );
}

function Plain({ children }: { children: ReactNode }) {
  return <span className="text-ink-muted">{children}</span>;
}

/** First name for a person, the whole name for a department. */
function shortName(subject: OutreachBrief["subject"]) {
  return subject.kind === "contact"
    ? (subject.name.split(/\s+/)[0] ?? subject.name)
    : subject.name;
}

export function OutreachPanel({
  brief,
  level = 2,
  linked = true,
  historyHref,
  openHref,
  compact = false,
}: {
  brief: OutreachBrief;
  /** Heading level: 2 on a page, 3 inside a form. */
  level?: 2 | 3;
  /** Record IDs link to their pages. Off in the log form, which must not be left. */
  linked?: boolean;
  /** Where "All N communications" goes (a page anchor on the record's own page). */
  historyHref?: string;
  /** In the form: the record's page, opened in a new tab. */
  openHref?: string;
  /** In the form: the first few of each list, so the five fields stay close. */
  compact?: boolean;
}) {
  const headingId = useId();
  const Heading = level === 2 ? "h2" : "h3";
  const s = brief.subject;
  const refFor = (ref: string) => (
    <RecordRef id={ref} href={linked ? `/communications/${ref}` : undefined} />
  );
  const none = brief.communicationCount === 0;
  const cap = compact ? 3 : Infinity;
  const members = brief.members.slice(0, cap);
  const topics = brief.topics.slice(0, cap);
  const initiatives = brief.initiatives.slice(0, cap);
  const commitments = brief.commitments.slice(0, cap);
  const more = (shown: number, total: number) =>
    total > shown && (
      <li className="text-caption text-ink-muted">and {total - shown} more</li>
    );
  // Counts only: the title and department are already on the page, or in the form's field.
  const intro = none
    ? "No communications yet"
    : `${brief.communicationCount} communication${brief.communicationCount === 1 ? "" : "s"}${brief.lastInteractionAt ? `, last on ${formatDate(brief.lastInteractionAt)}` : ""}`;

  return (
    <section
      aria-labelledby={headingId}
      className={sectionClass}
      data-testid="outreach-panel"
    >
      <Heading
        id={headingId}
        className="font-display text-lead font-semibold tracking-[-0.005em] text-ink"
      >
        Before you reach out to {shortName(s)}
      </Heading>
      <p className="mt-0.5 text-table text-ink-muted">{intro}</p>

      <dl className="mt-3 flex flex-col gap-3">
        <Row label="Relationship owner" testId="outreach-owners">
          {brief.owners.length === 0 ? (
            <Plain>No one owns this relationship yet.</Plain>
          ) : (
            <ul className="flex flex-col gap-1">
              {brief.owners.map((o) => (
                <li
                  key={o.id}
                  className="flex flex-wrap items-center gap-x-2 gap-y-0.5"
                >
                  <PersonChip name={o.name} />
                  <span className="font-semibold">{o.roleLabel}</span>
                  {o.inherited && (
                    <span className="text-caption text-ink-muted">
                      through the department
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Row>

        <Row label="Who has talked to them" testId="outreach-members">
          {brief.members.length === 0 ? (
            <Plain>Nobody from SGA has logged a conversation yet.</Plain>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {members.map((m) => (
                <li key={m.memberId} className="flex flex-col">
                  <span className="flex flex-wrap items-center gap-x-2">
                    <PersonChip name={m.name} />
                    <span className="text-caption text-ink-muted tabular-nums">
                      {m.communicationCount}{" "}
                      {m.communicationCount === 1
                        ? "conversation"
                        : "conversations"}
                      , last {formatDateShort(m.lastAt)}
                    </span>
                  </span>
                  {m.roles.length > 0 && (
                    <span className="pl-[30px] text-caption text-ink-muted">
                      {m.roles.join(" · ")}
                    </span>
                  )}
                </li>
              ))}
              {more(members.length, brief.members.length)}
            </ul>
          )}
        </Row>

        <Row label="What was discussed" testId="outreach-topics">
          {brief.topics.length === 0 ? (
            <Plain>Nothing yet.</Plain>
          ) : (
            <ul className="flex flex-col gap-1">
              {topics.map((t) => (
                <li
                  key={t.ref}
                  className="flex flex-wrap items-baseline gap-x-2"
                >
                  <span>{t.subject}</span>
                  {refFor(t.ref)}
                  <span className="text-caption text-ink-muted tabular-nums">
                    {t.count > 1 ? `${t.count} times, ` : ""}
                    {formatDateShort(t.occurredAt)}
                  </span>
                </li>
              ))}
              {more(topics.length, brief.topics.length)}
            </ul>
          )}
        </Row>

        <Row label="Initiatives" testId="outreach-initiatives">
          {brief.initiatives.length === 0 ? (
            <Plain>None linked.</Plain>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {initiatives.map((i) => (
                <li
                  key={i.id}
                  className="flex flex-wrap items-center gap-x-2 gap-y-1"
                >
                  <RecordRef
                    id={i.ref}
                    href={linked ? `/initiatives/${i.ref}` : undefined}
                  />
                  <span>{i.title}</span>
                  <StatusBadge
                    size="sm"
                    kind={i.statusKind}
                    label={i.statusLabel}
                  />
                </li>
              ))}
              {more(initiatives.length, brief.initiativeTotal)}
            </ul>
          )}
        </Row>

        <Row label="Latest response" testId="outreach-response">
          {brief.latestResponse ? (
            <span className="flex flex-col gap-0.5">
              <span className="line-clamp-3 whitespace-pre-line">
                {brief.latestResponse.summary}
              </span>
              <span className="flex flex-wrap items-center gap-x-2 text-caption text-ink-muted">
                {brief.latestResponse.responder
                  ? `${brief.latestResponse.responder}, `
                  : ""}
                {formatDate(brief.latestResponse.receivedAt)}
                {refFor(brief.latestResponse.communicationRef)}
              </span>
            </span>
          ) : (
            <Plain>No response recorded yet.</Plain>
          )}
        </Row>

        <Row label="Open commitments" testId="outreach-commitments">
          {brief.commitments.length === 0 ? (
            <Plain>Nothing outstanding.</Plain>
          ) : (
            <ul className="flex flex-col gap-2">
              {commitments.map((c) => (
                <li key={c.id} className="flex flex-col gap-0.5">
                  <span>{c.description}</span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-ink-muted">
                    {c.party === "sga" ? "SGA committed" : "They committed"}
                    {c.dueDate && !c.overdue
                      ? `, due ${formatDateShort(c.dueDate)}`
                      : ""}
                    {c.overdue && c.dueDate && (
                      <StatusBadge
                        size="sm"
                        bare
                        kind="attention"
                        label={`Was due ${formatDateShort(c.dueDate)}`}
                      />
                    )}
                    {refFor(c.communicationRef)}
                  </span>
                </li>
              ))}
              {more(commitments.length, brief.commitmentTotal)}
            </ul>
          )}
        </Row>
      </dl>

      {(historyHref || openHref) && (
        <p className="mt-3 text-table">
          {historyHref && !none && (
            <Link
              href={historyHref}
              className="font-medium text-ink-link hover:underline"
            >
              All {brief.communicationCount} communication
              {brief.communicationCount === 1 ? "" : "s"}
            </Link>
          )}
          {openHref && (
            <a
              href={openHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-ink-link hover:underline"
            >
              Open {s.kind === "contact" ? shortName(s) + "'s" : "the"} page in
              a new tab
            </a>
          )}
        </p>
      )}
    </section>
  );
}

/** The panel's shape while the brief loads, so the form does not jump when it arrives. */
export function OutreachPanelSkeleton() {
  return (
    <section
      className={sectionClass}
      role="status"
      aria-label="Loading what SGA already knows about them"
      data-testid="outreach-skeleton"
    >
      <Skeleton className="h-5 w-3/5" />
      <Skeleton className="mt-2 h-3.5 w-2/5" />
      <div className="mt-4 flex flex-col gap-3.5">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="flex gap-3">
            <Skeleton className="h-3.5 w-24 shrink-0" />
            <Skeleton className="h-3.5 w-full" />
          </div>
        ))}
      </div>
    </section>
  );
}

type Loaded = { request: string; brief?: OutreachBrief | null; error?: string };

/**
 * The panel inside the log form: fetches the brief for the chosen contact (or department)
 * through a Server Action, a skeleton in the meantime. Choosing someone else starts a new
 * request; a slow earlier answer is dropped.
 */
export function OutreachPanelLoader({
  contactId,
  departmentId,
  openHref,
}: {
  contactId?: string;
  departmentId?: string;
  openHref?: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const request = `${contactId ?? ""}:${departmentId ?? ""}:${attempt}`;

  useEffect(() => {
    let current = true;
    void loadOutreachBrief(contactId ? { contactId } : { departmentId }).then(
      (result) => {
        if (!current) return;
        setLoaded(
          result.ok
            ? { request, brief: result.data }
            : { request, error: result.error.message },
        );
      },
    );
    return () => {
      current = false;
    };
  }, [contactId, departmentId, request]);

  if (loaded?.request !== request) return <OutreachPanelSkeleton />;
  if (loaded.error)
    return (
      <div className={sectionClass} role="alert">
        <p className="text-table text-ink-danger">{loaded.error}</p>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="mt-1 text-table font-medium text-ink-link hover:underline"
        >
          Try again
        </button>
      </div>
    );
  if (!loaded.brief) return null;
  return (
    <OutreachPanel
      brief={loaded.brief}
      level={3}
      linked={false}
      compact
      openHref={openHref}
    />
  );
}
