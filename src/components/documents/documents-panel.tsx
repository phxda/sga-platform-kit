"use client";

import { startTransition, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { useToast } from "@/components/ui/toast";
import { Sheet } from "@/components/ui/sheet";
import { formatDate } from "@/lib/dates";
import { formatBytes } from "@/lib/documents";
import type { RecordType } from "@/lib/record-types";
import { setDocumentArchived } from "@/server/actions/documents";
import { linkRecords, unlinkRecords } from "@/server/actions/links";
import type { DocumentItem } from "@/server/queries/documents";
import { AttachDocument, type DocumentApi } from "./attach-document";

const link = "text-ink-link underline-offset-2 hover:underline";

function Preview({
  item,
  onClose,
}: {
  item: DocumentItem | null;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={item !== null}
      onOpenChange={(open) => !open && onClose()}
      title={item?.title ?? "Preview"}
      description={item?.mimeType ?? undefined}
      footer={
        item?.fileUrl ? (
          <a
            href={item.fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={link}
          >
            Open in a new tab
          </a>
        ) : undefined
      }
    >
      {item?.fileUrl &&
        (item.preview === "pdf" ? (
          <iframe
            src={item.fileUrl}
            title={`Preview of ${item.title}`}
            className="h-[70dvh] w-full rounded-control border border-line"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed URL
          <img
            src={item.fileUrl}
            alt={item.title}
            className="max-h-[70dvh] w-full rounded-control border border-line object-contain"
          />
        ))}
    </Sheet>
  );
}

type Done = { ok: boolean; error?: { message: string } };

/**
 * Documents attached to a record: uploaded files and pasted links, with a preview for PDFs
 * and images. Pass `canAttach` from `can(access, "log_records")`; RLS enforces it regardless.
 * Documents are archived, never deleted; once attached, only the uploader or Leadership
 * archives one (`canEditAny`).
 */
export function DocumentsPanel({
  self,
  items,
  canAttach,
  canEditAny,
  memberId,
  maxUploadMb,
  id = "documents",
  title = "Documents",
  api,
  detach,
  reattach,
}: {
  self: { type: RecordType | "finance_request"; id: string };
  items: DocumentItem[];
  canAttach: boolean;
  canEditAny: boolean;
  memberId: string | null;
  maxUploadMb: number;
  id?: string;
  title?: string;
  /** Finance requests pass their own writes (task 11.3); other records use the defaults. */
  api?: DocumentApi;
  /** Removes the document from the record; defaults to deleting the link. */
  detach?: (item: DocumentItem) => Promise<Done>;
  /** Undoes `detach`; pass both or neither. */
  reattach?: (item: DocumentItem) => Promise<Done>;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<DocumentItem | null>(null);

  function run(
    action: () => Promise<Done>,
    title: string,
    undo: typeof action,
  ) {
    start(async () => {
      const result = await action();
      if (!result.ok) return setError(result.error?.message ?? "Try again.");
      startTransition(() => {
        setError(null);
        toast.show({
          title,
          onUndo: async () => {
            const undone = await undo();
            if (!undone.ok)
              toast.show({
                title: "Couldn't undo",
                description: undone.error?.message,
              });
          },
        });
      });
    });
  }

  return (
    <Panel aria-labelledby={id}>
      <PanelHeading
        id={id}
        aside={
          canAttach ? (
            <AttachDocument self={self} maxUploadMb={maxUploadMb} api={api} />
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
        <EmptyState title="No documents yet">
          Upload a file or paste a link to a proposal, agenda, letter or other
          document.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line" data-testid={`${id}-list`}>
          {items.map((d) => {
            const mine = d.uploadedById !== null && d.uploadedById === memberId;
            return (
              <li
                key={d.linkId}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:px-5"
              >
                <div className="min-w-0">
                  <p className="text-ink [overflow-wrap:anywhere]">
                    {d.kind === "link" ? (
                      <a
                        href={d.url ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={link}
                      >
                        {d.title}
                      </a>
                    ) : d.preview ? (
                      <button
                        type="button"
                        className={`${link} text-left`}
                        onClick={() => setPreviewing(d)}
                      >
                        {d.title}
                      </button>
                    ) : d.fileUrl ? (
                      <a href={d.fileUrl} className={link}>
                        {d.title}
                      </a>
                    ) : (
                      d.title
                    )}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {d.kind === "link" ? "Link" : "File"}
                    {d.sizeBytes ? ` · ${formatBytes(d.sizeBytes)}` : ""}
                    {` · Added ${formatDate(d.createdAt)}`}
                    {d.uploadedByName ? ` by ${d.uploadedByName}` : ""}
                  </p>
                </div>
                {canAttach && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={pending}
                      aria-label={`Remove ${d.title} from this record`}
                      onClick={() =>
                        run(
                          () =>
                            detach
                              ? detach(d)
                              : unlinkRecords({ linkId: d.linkId }),
                          `${d.title} removed from this record`,
                          () =>
                            reattach
                              ? reattach(d)
                              : linkRecords({
                                  from: self as {
                                    type: RecordType;
                                    id: string;
                                  },
                                  to: { type: "document", id: d.id },
                                }),
                        )
                      }
                    >
                      Remove
                    </Button>
                    {(canEditAny || mine) && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        aria-label={`Archive ${d.title}`}
                        onClick={() =>
                          run(
                            () =>
                              setDocumentArchived({ id: d.id, archived: true }),
                            `${d.title} archived`,
                            () =>
                              setDocumentArchived({
                                id: d.id,
                                archived: false,
                              }),
                          )
                        }
                      >
                        Archive
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Preview item={previewing} onClose={() => setPreviewing(null)} />
    </Panel>
  );
}
