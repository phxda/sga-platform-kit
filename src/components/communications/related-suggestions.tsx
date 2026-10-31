"use client";

import { CheckIcon, PlusIcon } from "@radix-ui/react-icons";
import { useEffect, useState } from "react";
import { RecordRef } from "@/components/ui/record-ref";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { COMM_KIND } from "@/lib/communications";
import { formatDateShort } from "@/lib/dates";
import type { RecordType } from "@/lib/record-types";
import type { StatusKind } from "@/lib/status-kinds";
import type { RelatedSuggestions } from "@/lib/schemas/suggestions";
import { loadRelatedSuggestions } from "@/server/actions/suggestions";

// Related-record suggestions in the log form (task 3.13). Loads in the background as the
// subject and summary are typed (debounced) and when a contact or department is chosen; the
// form never waits for it. One tap adds a suggestion to the communication's links, which are
// saved with the communication. A slow earlier answer is dropped.

const DEBOUNCE_MS = 400;

export type SuggestedLink = {
  type: Extract<RecordType, "initiative" | "communication">;
  id: string;
  ref: string;
  title: string;
};

type Loaded = {
  request: string;
  data?: RelatedSuggestions;
  error?: boolean;
};

export function RelatedSuggestionsLoader({
  subject,
  summary,
  contactId,
  departmentId,
  linkedKeys,
  onLink,
}: {
  subject: string;
  summary: string;
  contactId?: string;
  departmentId?: string;
  /** "type:id" of everything already linked, so those show as linked. */
  linkedKeys: Set<string>;
  onLink: (link: SuggestedLink) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const subjectText = subject.trim();
  const summaryText = summary.trim();
  const active =
    subjectText.length >= 3 ||
    summaryText.length >= 3 ||
    Boolean(contactId || departmentId);
  const request = JSON.stringify([
    subjectText,
    summaryText,
    contactId ?? "",
    departmentId ?? "",
    attempt,
  ]);

  useEffect(() => {
    if (!active) return;
    let current = true;
    const timer = setTimeout(() => {
      void loadRelatedSuggestions({
        subject: subjectText,
        summary: summaryText,
        contactId,
        departmentId,
      }).then((result) => {
        if (!current) return;
        setLoaded(
          result.ok ? { request, data: result.data } : { request, error: true },
        );
      });
    }, DEBOUNCE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [active, subjectText, summaryText, contactId, departmentId, request]);

  if (!active) return null;
  const settled = loaded?.request === request;
  // Keep the previous answer on screen while the next one loads, so the list does not jump.
  const shown = loaded?.data;

  if (!shown && !loaded?.error && !settled)
    return (
      <section
        className="flex flex-col gap-2"
        aria-label="Possibly related"
        aria-busy="true"
        data-testid="suggestions-skeleton"
      >
        <Skeleton className="h-3.5 w-1/3" />
        <Skeleton className="h-9 w-full" />
      </section>
    );

  if (!shown) {
    if (!settled) return null;
    return (
      <p className="text-caption text-ink-muted" role="status">
        Couldn&apos;t look for related records.{" "}
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="font-medium text-ink-link hover:underline"
        >
          Try again
        </button>
      </p>
    );
  }

  const items: (SuggestedLink & {
    statusKind: StatusKind;
    statusLabel: string;
    note: string;
  })[] = [
    ...shown.initiatives.map((i) => ({
      type: "initiative" as const,
      id: i.id,
      ref: i.ref,
      title: i.title,
      statusKind: i.statusKind,
      statusLabel: i.statusLabel,
      note:
        i.reason === "linked" || i.also === "linked"
          ? "Open, linked to this contact or department"
          : "Similar initiative",
    })),
    ...shown.communications.map((c) => ({
      type: "communication" as const,
      id: c.id,
      ref: c.ref,
      title: c.title,
      statusKind: COMM_KIND[c.statusKind],
      statusLabel: c.statusLabel,
      note: `Earlier communication, ${formatDateShort(c.occurredAt)}`,
    })),
  ];
  if (items.length === 0) return null;

  return (
    <section
      className="flex flex-col gap-1.5"
      aria-label="Possibly related"
      aria-busy={!settled}
      data-testid="suggestions"
    >
      <h3 className="text-table font-semibold text-ink">Possibly related</h3>
      <ul className="flex flex-col gap-1.5">
        {items.map((item) => {
          const isLinked = linkedKeys.has(`${item.type}:${item.id}`);
          return (
            <li
              key={`${item.type}:${item.id}`}
              data-testid="suggestion"
              data-linked={isLinked}
              className="flex flex-col gap-1.5 rounded-control border border-line bg-surface-sunken px-3 py-2 sm:flex-row sm:items-center sm:gap-3"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <RecordRef id={item.ref} />
                  <span className="min-w-0 truncate text-table text-ink">
                    {item.title}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-ink-muted">
                  <StatusBadge
                    kind={item.statusKind}
                    label={item.statusLabel}
                    size="sm"
                    bare
                  />
                  <span>{item.note}</span>
                </div>
              </div>
              {isLinked ? (
                <span
                  className="inline-flex h-8 items-center gap-1.5 text-table font-medium text-ink-muted"
                  data-testid="suggestion-linked"
                >
                  <CheckIcon aria-hidden="true" />
                  Linked
                </span>
              ) : (
                <button
                  type="button"
                  aria-label={`Link ${item.ref}`}
                  onClick={() =>
                    onLink({
                      type: item.type,
                      id: item.id,
                      ref: item.ref,
                      title: item.title,
                    })
                  }
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 self-start rounded-control border border-line-strong bg-surface px-2.5 text-table font-medium text-ink hover:bg-surface-hover sm:self-auto"
                >
                  <PlusIcon aria-hidden="true" />
                  Link
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
