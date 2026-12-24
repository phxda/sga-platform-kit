"use client";

import { Cross2Icon, Link2Icon } from "@radix-ui/react-icons";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DecisionForm } from "@/components/decisions/decision-form";
import { ContactForm } from "@/components/directory/contact-form";
import { AttachDocumentSheet } from "@/components/documents/attach-document";
import { LogCommunicationSheet } from "@/components/communications/log-sheet";
import { InitiativeForm } from "@/components/initiatives/initiative-form";
import { PostUpdateForm } from "@/components/initiatives/post-update";
import { UploadMinutes } from "@/components/minutes/upload-minutes";
import { NextActionForm } from "@/components/tasks/add-next-action";
import { Combobox } from "@/components/ui/combobox";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordRef } from "@/components/ui/record-ref";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/action-result";
import { quickAction, type QuickActionKey } from "@/lib/quick-actions";
import { RECORD_TYPE_LABELS, type RecordType } from "@/lib/record-types";
import { linkRecords } from "@/server/actions/links";
import {
  loadContactSheet,
  loadDecisionSheet,
  loadDocumentSheet,
  loadFollowUpSheet,
  loadInitiativeSheet,
  loadMinutesSheet,
  loadPostUpdateSheet,
  type QuickContext,
} from "@/server/actions/quick-actions";

type SheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pathname: string;
};

/**
 * The chosen action's sheet. Keyed by opening, so each starts fresh and loads anew. Also
 * the sheets My Work's quick-log bar and its "Post update" buttons open (task 6.3).
 */
export function ActionSheet({
  action,
  ...props
}: SheetProps & { action: QuickActionKey }) {
  switch (action) {
    case "initiative":
      return <InitiativeSheet {...props} />;
    case "communication":
      return <LogCommunicationSheet {...props} />;
    case "meeting":
      return <LogCommunicationSheet {...props} variant="meeting" />;
    case "contact":
      return <ContactSheet {...props} />;
    case "decision":
      return <DecisionSheet {...props} />;
    case "update":
      return <PostUpdateSheet {...props} />;
    case "follow-up":
      return <FollowUpSheet {...props} />;
    case "document":
      return <DocumentSheet {...props} />;
    case "minutes":
      return <MinutesSheet {...props} />;
  }
}

/** Loads a sheet's lists once, when it mounts (each opening mounts a fresh sheet). */
function useSheetData<T>(
  load: (pathname: string) => Promise<ActionResult<T>>,
  pathname: string,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void load(pathname).then((result) => {
      if (!current) return;
      if (result.ok) setData(result.data);
      else setError(result.error.message);
    });
    return () => {
      current = false;
    };
    // Loaded once per opening: the sheet is keyed by opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { data, error };
}

function Loading({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-table text-ink-danger">
      {error}
    </p>
  ) : (
    <p role="status" className="text-table text-ink-muted">
      Loading the form
    </p>
  );
}

/** "Linked to INI-0042 Title", with a way to leave the link off. */
function LinkedTo({
  context,
  linked,
  onLinkedChange,
}: {
  context: QuickContext;
  linked: boolean;
  onLinkedChange?: (linked: boolean) => void;
}) {
  const name = context.ref ?? RECORD_TYPE_LABELS[context.type];
  if (!linked) {
    return (
      <p className="mb-4 text-table text-ink-muted">
        Not linked to {name}.{" "}
        <button
          type="button"
          onClick={() => onLinkedChange?.(true)}
          className="font-medium text-ink-link hover:underline"
        >
          Link it
        </button>
      </p>
    );
  }
  return (
    <p
      data-testid="quick-linked-to"
      className="mb-4 flex min-w-0 items-center gap-2 rounded-control border border-line bg-surface-sunken py-1 pr-1 pl-2.5 text-table"
    >
      <Link2Icon aria-hidden="true" className="shrink-0 text-ink-muted" />
      <span className="shrink-0 text-ink-muted">Linked to</span>
      {context.ref ? (
        <RecordRef id={context.ref} />
      ) : (
        <span className="text-caption text-ink-muted">
          {RECORD_TYPE_LABELS[context.type]}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-ink">{context.title}</span>
      {onLinkedChange ? (
        <button
          type="button"
          aria-label={`Don't link to ${name}`}
          onClick={() => onLinkedChange(false)}
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-surface-hover hover:text-ink"
        >
          <Cross2Icon aria-hidden="true" />
        </button>
      ) : (
        <span className="size-1 shrink-0" />
      )}
    </p>
  );
}

/**
 * After a new record is saved from a sheet: link it to the record on screen (when kept) and
 * stay on the page, or, with nothing on screen, open the new record.
 */
function useFinish(type: RecordType, href: (ref: string) => string) {
  const router = useRouter();
  const toast = useToast();
  return async (
    saved: { id: string; ref: string },
    linkTo: QuickContext | null,
    close: () => void,
    stay = false,
  ) => {
    close();
    if (!linkTo) {
      if (!stay) router.push(href(saved.ref));
      return;
    }
    const linked = await linkRecords({
      from: { type, id: saved.id },
      to: { type: linkTo.type, id: linkTo.id },
    });
    if (!linked.ok)
      toast.show({
        title: `${saved.ref} isn't linked to ${linkTo.ref ?? linkTo.title}`,
        description: linked.error.message,
      });
  };
}

function InitiativeSheet({ open, onOpenChange, pathname }: SheetProps) {
  const { data, error } = useSheetData(loadInitiativeSheet, pathname);
  const [linked, setLinked] = useState(true);
  const finish = useFinish("initiative", (ref) => `/initiatives/${ref}`);
  const close = () => onOpenChange(false);
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={quickAction("initiative").label}
      description="Required fields first; everything else is under Add details."
    >
      {!data && <Loading error={error} />}
      {data && (
        <>
          {data.context && (
            <LinkedTo
              context={data.context}
              linked={linked}
              onLinkedChange={setLinked}
            />
          )}
          <InitiativeForm
            mode="create"
            options={data.options}
            defs={data.defs}
            members={data.members}
            meId={data.meId}
            canChangeOriginator={data.canChangeOriginator}
            stickyActions
            onCancel={close}
            onSaved={(saved) =>
              void finish(saved, linked ? data.context : null, close)
            }
          />
        </>
      )}
    </Sheet>
  );
}

function ContactSheet({ open, onOpenChange, pathname }: SheetProps) {
  const { data, error } = useSheetData(loadContactSheet, pathname);
  const [linked, setLinked] = useState(true);
  const finish = useFinish("contact", (ref) => `/contacts/${ref}`);
  const close = () => onOpenChange(false);
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={quickAction("contact").label}
      description="A name is enough to start. Add the rest when you have it."
    >
      {!data && <Loading error={error} />}
      {data && (
        <>
          {data.context && (
            <LinkedTo
              context={data.context}
              linked={linked}
              onLinkedChange={setLinked}
            />
          )}
          <ContactForm
            defs={data.defs}
            members={data.members}
            departments={data.departments}
            defaultDepartmentId={data.departmentId}
            stickyActions
            onCancel={close}
            onSaved={(saved) =>
              // Over its department's page, the new contact shows there: stay.
              void finish(
                saved,
                linked ? data.context : null,
                close,
                data.onDepartmentPage,
              )
            }
          />
        </>
      )}
    </Sheet>
  );
}

function DecisionSheet({ open, onOpenChange, pathname }: SheetProps) {
  const { data, error } = useSheetData(loadDecisionSheet, pathname);
  const [linked, setLinked] = useState(true);
  const finish = useFinish("decision", (ref) => `/decisions/${ref}`);
  const close = () => onOpenChange(false);
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={quickAction("decision").label}
      description="What was decided, when and by whom."
    >
      {!data && <Loading error={error} />}
      {data && (
        <>
          {data.context && (
            <LinkedTo
              context={data.context}
              linked={linked}
              onLinkedChange={setLinked}
            />
          )}
          <DecisionForm
            stickyActions
            onCancel={close}
            onSaved={(saved) =>
              void finish(saved, linked ? data.context : null, close)
            }
          />
        </>
      )}
    </Sheet>
  );
}

function PostUpdateSheet({ open, onOpenChange, pathname }: SheetProps) {
  const { data, error } = useSheetData(loadPostUpdateSheet, pathname);
  const [chosen, setChosen] = useState<string | null>(null);
  const close = () => onOpenChange(false);
  const selectedId = chosen ?? data?.selectedId ?? null;
  const selected = data?.initiatives.find((i) => i.id === selectedId) ?? null;
  const body = useRef<HTMLDivElement>(null);
  // The form arrives after the sheet opens: start in "What changed?" when the initiative
  // is known, else in the initiative picker.
  const ready = Boolean(data);
  const selectedKey = selected?.id ?? null;
  useEffect(() => {
    if (!ready) return;
    body.current
      ?.querySelector<HTMLElement>(selectedKey ? "textarea" : "input")
      ?.focus();
  }, [ready, selectedKey]);
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={quickAction("update").label}
      description="What changed, and where the initiative stands now."
    >
      {!data && <Loading error={error} />}
      {data && data.initiatives.length === 0 && (
        <EmptyState title="No open initiatives to update">
          Initiatives you started, lead or support appear here while they are
          open.
        </EmptyState>
      )}
      {data && data.initiatives.length > 0 && (
        <div ref={body} className="flex flex-col gap-4">
          <Combobox
            id="quick-update-initiative"
            label="Initiative"
            required
            options={data.initiatives.map((i) => ({
              value: i.id,
              label: i.title,
              description: i.ref,
            }))}
            value={selectedId}
            onValueChange={(id) => setChosen(id)}
            placeholder="Search your initiatives"
            hint={
              selected
                ? undefined
                : "Open initiatives you started, lead or support."
            }
          />
          {selected && (
            <PostUpdateForm
              key={selected.id}
              initiativeId={selected.id}
              statusId={selected.statusId}
              statuses={selected.statuses}
              allStatuses={data.allStatuses}
              outcomes={data.outcomes}
              members={data.members}
              meId={data.meId}
              stickyActions
              onCancel={close}
              onPosted={close}
            />
          )}
        </div>
      )}
    </Sheet>
  );
}

function FollowUpSheet({ open, onOpenChange, pathname }: SheetProps) {
  const toast = useToast();
  const { data, error } = useSheetData(loadFollowUpSheet, pathname);
  const [linked, setLinked] = useState(true);
  const close = () => onOpenChange(false);
  const attachable = Object.keys(data?.link ?? {}).length > 0;
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={quickAction("follow-up").label}
      description="Who does what, by when. It shows in their Calendar and Follow-Ups."
    >
      {!data && <Loading error={error} />}
      {data && (
        <>
          {data.context && attachable && (
            <LinkedTo
              context={data.context}
              linked={linked}
              onLinkedChange={setLinked}
            />
          )}
          <NextActionForm
            label={quickAction("follow-up").label}
            members={data.members}
            defaultOwnerId={data.meId}
            defaultTitle={data.defaultTitle}
            defaultDueDate={data.defaultDueDate}
            link={linked ? data.link : undefined}
            submitLabel="Add follow-up"
            stickyActions
            onCancel={close}
            onAdded={(ref) => {
              close();
              toast.show({ title: `Added ${ref}` });
            }}
          />
        </>
      )}
    </Sheet>
  );
}

function DocumentSheet({ open, onOpenChange, pathname }: SheetProps) {
  const { data, error } = useSheetData(loadDocumentSheet, pathname);
  if (!data)
    return (
      <Sheet open={open} onOpenChange={onOpenChange} title="Attach a document">
        <Loading error={error} />
      </Sheet>
    );
  return (
    <AttachDocumentSheet
      open={open}
      onOpenChange={onOpenChange}
      self={data.context}
      maxUploadMb={data.maxUploadMb}
    />
  );
}

function MinutesSheet({ open, onOpenChange, pathname }: SheetProps) {
  const { data, error } = useSheetData(loadMinutesSheet, pathname);
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={quickAction("minutes").label}
      description="Find the action items in a committee's minutes, then review each one."
    >
      {!data && <Loading error={error} />}
      {data && (
        <UploadMinutes
          data={data}
          defaultCommitteeId={data.committeeId}
          stickyActions
          onCancel={() => onOpenChange(false)}
          onDone={() => onOpenChange(false)}
        />
      )}
    </Sheet>
  );
}
