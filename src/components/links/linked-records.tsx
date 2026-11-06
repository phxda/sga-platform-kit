"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import {
  RECORD_TYPE_LABELS,
  RECORD_TYPES,
  type RecordType,
} from "@/lib/record-types";
import { linkRecords, unlinkRecords } from "@/server/actions/links";
import type { LinkCandidate, LinkedRecord } from "@/server/queries/links";
import { RecordPicker } from "./record-picker";

/**
 * Linked records of any type, shown on both ends of a link. Add through the picker, remove
 * with one click; both change the record on the other side too. Pass `canLink` from
 * `can(access, "log_records")`; RLS enforces it regardless.
 */
export function LinkedRecords({
  self,
  items,
  canLink,
  allowedTypes = RECORD_TYPES,
  id = "linked-records",
  title = "Linked records",
  empty = "Link initiatives, communications, decisions, documents, contacts and departments. The link shows on both records.",
  addLabel = "Link records",
  buttonText,
  api,
}: {
  self: { type: RecordType | "finance_request"; id: string };
  items: LinkedRecord[];
  canLink: boolean;
  allowedTypes?: readonly RecordType[];
  id?: string;
  /** Panel heading, when a page shows links of some types in their own panel. */
  title?: string;
  /** What the empty panel says will appear. */
  empty?: string;
  addLabel?: string;
  /** Shorter visible text for the add button in narrow columns; addLabel stays its name. */
  buttonText?: string;
  /** Finance requests pass their own writes (task 11.3); other records use the defaults. */
  api?: {
    link: (record: LinkCandidate) => Promise<ActionResult<unknown>>;
    unlink: (item: LinkedRecord) => Promise<ActionResult<unknown>>;
  };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const excluded = new Set([
    `${self.type}:${self.id}`,
    ...items.map((i) => `${i.type}:${i.id}`),
  ]);

  function add(record: LinkCandidate) {
    start(async () => {
      const result = api
        ? await api.link(record)
        : await linkRecords({
            from: self as { type: RecordType; id: string },
            to: { type: record.type, id: record.id },
          });
      if (!result.ok) return setError(result.error.message);
      setError(null);
      setOpen(false);
      router.refresh();
    });
  }

  function remove(item: LinkedRecord) {
    start(async () => {
      const result = api
        ? await api.unlink(item)
        : await unlinkRecords({ linkId: item.linkId });
      if (!result.ok) return setError(result.error.message);
      setError(null);
      router.refresh();
    });
  }

  return (
    <Panel aria-labelledby={id}>
      <PanelHeading
        id={id}
        aside={
          canLink ? (
            <Button
              size="sm"
              variant="secondary"
              aria-label={buttonText ? addLabel : undefined}
              onClick={() => {
                setError(null);
                setOpen(true);
              }}
            >
              {buttonText ?? addLabel}
            </Button>
          ) : (
            `${items.length} total`
          )
        }
      >
        {title}
      </PanelHeading>
      {error && (
        <p
          role="alert"
          className="px-4 pt-3 text-table text-ink-danger sm:px-5"
        >
          {error}
        </p>
      )}
      {items.length === 0 ? (
        <EmptyState title="Nothing linked yet">{empty}</EmptyState>
      ) : (
        <ul className="divide-y divide-line" data-testid={id}>
          {items.map((item) => (
            <li
              key={item.linkId}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3 sm:px-5"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-caption text-ink-muted">
                  {item.type === "finance_request"
                    ? "Finance request"
                    : RECORD_TYPE_LABELS[item.type]}
                </span>
                {item.ref && (
                  <RecordRef id={item.ref} href={item.href ?? undefined} />
                )}
                <span className="text-ink">{item.title}</span>
              </div>
              {canLink && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pending}
                  aria-label={`Remove link to ${item.title}`}
                  onClick={() => remove(item)}
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={addLabel}
        description="Find a record by type and title, or paste its ID."
        footer={
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        }
      >
        <RecordPicker
          onPick={add}
          excluded={excluded}
          allowedTypes={allowedTypes}
          pending={pending}
        />
      </Dialog>
    </Panel>
  );
}
