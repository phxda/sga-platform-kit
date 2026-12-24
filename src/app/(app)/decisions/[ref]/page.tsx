import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DocumentsPanel } from "@/components/documents/documents-panel";
import { LinkedRecords } from "@/components/links/linked-records";
import { buttonClass } from "@/components/ui/button";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { formatDate } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { RECORD_TYPES } from "@/lib/record-types";
import { getDecision } from "@/server/queries/decisions";
import { getMaxUploadMb, listDocumentsFor } from "@/server/queries/documents";
import { getLinkedRecords } from "@/server/queries/links";
import { getMyAccess } from "@/server/queries/members";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { RecordSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Decision · SGA Platform" };

async function Content({ params }: { params: Promise<{ ref: string }> }) {
  await connection();
  const { ref } = await params;
  const [d, access] = await Promise.all([
    getDecision(ref.toUpperCase()),
    getMyAccess(),
  ]);
  if (!d) notFound();
  const [linked, documents, maxUploadMb] = await Promise.all([
    getLinkedRecords("decision", d.id),
    listDocumentsFor("decision", d.id),
    getMaxUploadMb(),
  ]);
  const canLink = can(access, "log_records");
  const canEdit =
    can(access, "edit_any_record") ||
    (canLink && d.createdBy === access.memberId);

  return (
    <>
      <Breadcrumb
        items={[{ label: "Decisions", href: "/decisions" }, { label: d.ref }]}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-title font-semibold [overflow-wrap:anywhere]">
            {d.title}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-ink-muted">
            <RecordRef id={d.ref} copyable />
            <span className="tabular-nums">{formatDate(d.decidedOn)}</span>
            <span>{d.decidedBy}</span>
          </p>
        </div>
        {canEdit && (
          <Link
            href={`/decisions/${d.ref}/edit`}
            className={buttonClass("secondary")}
          >
            Edit
          </Link>
        )}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Panel aria-labelledby="description">
          <PanelHeading id="description">Description</PanelHeading>
          <p className="max-w-[68ch] px-4 py-3 whitespace-pre-line text-ink sm:px-5">
            {d.description || (
              <span className="text-ink-subtle">No description.</span>
            )}
          </p>
        </Panel>
        <div className="flex flex-col gap-5">
          <LinkedRecords
            self={{ type: "decision", id: d.id }}
            items={linked.filter((l) => l.type !== "document")}
            canLink={canLink}
            allowedTypes={RECORD_TYPES.filter((t) => t !== "document")}
            empty="Link the initiatives, communications, contacts and departments this decision relates to. The link shows on both records."
          />
          <DocumentsPanel
            self={{ type: "decision", id: d.id }}
            items={documents}
            canAttach={canLink}
            canEditAny={can(access, "edit_any_record")}
            memberId={access.memberId}
            maxUploadMb={maxUploadMb}
          />
        </div>
      </div>
    </>
  );
}

export default function Page(props: { params: Promise<{ ref: string }> }) {
  return (
    <Suspense fallback={<RecordSkeleton />}>
      <Content params={props.params} />
    </Suspense>
  );
}
