"use client";

import { useState, useTransition } from "react";
import { DocumentsPanel } from "@/components/documents/documents-panel";
import type { DocumentApi } from "@/components/documents/attach-document";
import { LinkedRecords } from "@/components/links/linked-records";
import { Button } from "@/components/ui/button";
import { FINANCE_LINK_TYPES } from "@/lib/schemas/finance";
import {
  attachFinanceFile,
  attachFinanceLink,
  detachFinanceDocument,
  discardFinanceUpload,
  linkFinanceRecord,
  prepareFinanceDocumentUpload,
  setFinanceRequestArchived,
  unlinkFinanceRecord,
} from "@/server/actions/finance";
import type { DocumentItem } from "@/server/queries/documents";
import type { LinkedRecord } from "@/server/queries/links";

/** Documents on a finance request: the shared panel, wired to the finance actions. */
export function FinanceDocuments({
  requestId,
  items,
  canAttach,
  canEditAny,
  memberId,
  maxUploadMb,
}: {
  requestId: string;
  items: DocumentItem[];
  canAttach: boolean;
  canEditAny: boolean;
  memberId: string | null;
  maxUploadMb: number;
}) {
  const api: DocumentApi = {
    prepare: prepareFinanceDocumentUpload,
    attachFile: (input) =>
      attachFinanceFile({ ...input, financeRequestId: requestId }),
    attachLink: (input) =>
      attachFinanceLink({ ...input, financeRequestId: requestId }),
    discard: discardFinanceUpload,
  };
  return (
    <DocumentsPanel
      self={{ type: "finance_request", id: requestId }}
      items={items}
      canAttach={canAttach}
      canEditAny={canEditAny}
      memberId={memberId}
      maxUploadMb={maxUploadMb}
      api={api}
      detach={(item) =>
        detachFinanceDocument({
          linkId: item.linkId,
          financeRequestId: requestId,
        })
      }
      reattach={(item) =>
        linkFinanceRecord({
          financeRequestId: requestId,
          to: { type: "document", id: item.id },
        })
      }
    />
  );
}

/** Records linked to a finance request (initiatives, communications and so on). */
export function FinanceLinks({
  requestId,
  items,
  canLink,
}: {
  requestId: string;
  items: LinkedRecord[];
  canLink: boolean;
}) {
  return (
    <LinkedRecords
      self={{ type: "finance_request", id: requestId }}
      items={items}
      canLink={canLink}
      allowedTypes={FINANCE_LINK_TYPES}
      empty="Link the initiative, communication, decision, contact or department this request relates to."
      api={{
        link: (record) =>
          linkFinanceRecord({
            financeRequestId: requestId,
            to: { type: record.type, id: record.id },
          }),
        unlink: (item) =>
          unlinkFinanceRecord({
            linkId: item.linkId,
            financeRequestId: requestId,
          }),
      }}
    />
  );
}

/** Requests are archived, never deleted. */
export function ArchiveButton({
  requestId,
  archived,
}: {
  requestId: string;
  archived: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await setFinanceRequestArchived({
              id: requestId,
              archived: !archived,
            });
            if (!result.ok) return setError(result.error.message);
            setError(null);
          })
        }
      >
        {archived ? "Restore from archive" : "Archive request"}
      </Button>
      {error && (
        <p role="alert" className="text-table text-ink-danger">
          {error}
        </p>
      )}
    </div>
  );
}
