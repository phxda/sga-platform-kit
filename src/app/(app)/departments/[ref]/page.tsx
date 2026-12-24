import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomFieldList } from "@/components/custom-fields/custom-field-value";
import { LogCommunicationButton } from "@/components/communications/log-button";
import { OutreachPanel } from "@/components/communications/outreach-panel";
import { ArchiveButton } from "@/components/directory/archive-button";
import { CopyableText } from "@/components/directory/copyable-text";
import { RelationshipOwners } from "@/components/directory/relationship-owners";
import {
  AssociatedInitiatives,
  CommunicationHistory,
  NotesPanel,
  OutstandingItems,
} from "@/components/directory/related-sections";
import { NextActionList } from "@/components/tasks/next-action-list";
import { DocumentsPanel } from "@/components/documents/documents-panel";
import { LinkedRecords } from "@/components/links/linked-records";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { memberNames } from "@/lib/custom-fields/engine";
import { formatDate } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { DEPARTMENT_KIND_LABELS } from "@/lib/schemas/directory";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import {
  getDepartmentPage,
  HISTORY_PAGE_SIZE,
} from "@/server/queries/directory";
import { getMaxUploadMb, listDocumentsFor } from "@/server/queries/documents";
import { getLinkedRecords } from "@/server/queries/links";
import { getOutreachBrief } from "@/server/queries/outreach";
import { RECORD_TYPES } from "@/lib/record-types";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { todayIso } from "@/lib/dates";
import { listTasksFor } from "@/server/queries/tasks";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { RecordSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Department · SGA Platform" };

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="contents">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

const NOT_SET = <span className="text-ink-subtle">Not set</span>;
const linkClass = "text-ink-link underline-offset-2 hover:underline";

async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ ref: string }>;
  searchParams: Promise<{ history?: string }>;
}) {
  await connection();
  const { ref } = await params;
  const { history } = await searchParams;
  const historyLimit = Math.min(
    Math.max(
      Number.parseInt(history ?? "", 10) || HISTORY_PAGE_SIZE,
      HISTORY_PAGE_SIZE,
    ),
    100000,
  );
  const [page, access, defs, members] = await Promise.all([
    getDepartmentPage(ref.toUpperCase(), historyLimit),
    getMyAccess(),
    getCustomFieldDefs("department", true),
    getMemberDirectory(),
  ]);
  if (!page) notFound();
  const [linked, documents, maxUploadMb, brief, tasks] = await Promise.all([
    getLinkedRecords("department", page.department.id),
    listDocumentsFor("department", page.department.id),
    getMaxUploadMb(),
    getOutreachBrief({ departmentId: page.department.id }),
    listTasksFor({ departmentId: page.department.id }),
  ]);
  const { department: d, parent } = page;
  const canEdit = can(access, "log_records");

  return (
    <>
      <Breadcrumb
        items={[
          {
            label: "Contacts and Departments",
            href: "/contacts?view=organizations",
          },
          { label: d.ref },
        ]}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-title font-semibold">{d.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-ink-muted">
            <RecordRef id={d.ref} copyable />
            <span>{DEPARTMENT_KIND_LABELS[d.kind]}</span>
            {d.is_archived && <span className="font-semibold">Archived</span>}
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <LogCommunicationButton variant="secondary" />
            <Link
              href={`/departments/${d.ref}/edit`}
              className={buttonClass("secondary")}
            >
              Edit
            </Link>
            <ArchiveButton
              kind="department"
              id={d.id}
              archived={d.is_archived}
            />
          </div>
        )}
      </div>
      {d.description && (
        <p className="mt-3 max-w-[68ch] whitespace-pre-line text-ink-muted">
          {d.description}
        </p>
      )}

      {brief && (
        <div className="mt-5">
          <OutreachPanel brief={brief} historyHref="#history" />
        </div>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="flex flex-col gap-5">
          <Panel aria-labelledby="details">
            <PanelHeading id="details">Details</PanelHeading>
            <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2.5 px-4 py-3 text-table sm:px-5">
              <Row label="Part of">
                {parent ? (
                  <Link
                    href={`/departments/${parent.ref}`}
                    className={linkClass}
                  >
                    {parent.name}
                  </Link>
                ) : (
                  NOT_SET
                )}
              </Row>
              <Row label="Website">
                {d.website ? (
                  <a
                    href={d.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    {d.website.replace(/^https?:\/\//i, "")}
                  </a>
                ) : (
                  NOT_SET
                )}
              </Row>
              <Row label="Email">
                {d.email ? (
                  <CopyableText label="email" value={d.email} />
                ) : (
                  NOT_SET
                )}
              </Row>
              <Row label="Phone">
                {d.phone ? (
                  <CopyableText label="phone" value={d.phone} />
                ) : (
                  NOT_SET
                )}
              </Row>
              <Row label="Location">
                {d.location ? (
                  <CopyableText label="location" value={d.location} />
                ) : (
                  NOT_SET
                )}
              </Row>
              <Row label="Subject areas">
                {d.subject_areas.length ? (
                  <ul className="flex flex-wrap gap-1">
                    {d.subject_areas.map((s) => (
                      <li
                        key={s}
                        className="rounded-control border border-line bg-surface-sunken px-1.5 py-px text-caption"
                      >
                        {s}
                      </li>
                    ))}
                  </ul>
                ) : (
                  NOT_SET
                )}
              </Row>
              <Row label="Last interaction">
                <span data-testid="last-interaction">
                  {page.lastInteractionAt
                    ? formatDate(page.lastInteractionAt)
                    : "No interactions yet"}
                </span>
                {page.communicationCount > 0 && (
                  <span className="text-ink-muted">
                    {" "}
                    ({page.communicationCount} communication
                    {page.communicationCount === 1 ? "" : "s"})
                  </span>
                )}
              </Row>
            </dl>
            <CustomFieldList
              defs={defs}
              values={d.customFields}
              members={memberNames(members)}
              className="border-t border-line px-4 py-3 sm:px-5"
            />
          </Panel>

          <Panel aria-labelledby="owners">
            <PanelHeading id="owners">Relationship owner</PanelHeading>
            <RelationshipOwners
              owners={page.owners}
              members={members.filter((m) => m.active)}
              target={{ departmentId: d.id }}
              canAssign={can(access, "assign_relationship_owners")}
            />
          </Panel>

          <Panel aria-labelledby="contacts">
            <PanelHeading id="contacts" aside={`${page.contacts.length}`}>
              Contacts
            </PanelHeading>
            {page.contacts.length === 0 ? (
              <EmptyState title="No contacts yet">
                People who work in this department appear here.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {page.contacts.map((c) => (
                  <li key={c.id} className="px-4 py-3 sm:px-5">
                    <Link
                      href={`/contacts/${c.ref}`}
                      className="text-ink-link underline"
                    >
                      {c.full_name}
                    </Link>
                    {c.title && (
                      <span className="text-ink-muted"> · {c.title}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {page.children.length > 0 && (
            <Panel aria-labelledby="children">
              <PanelHeading id="children">Within this department</PanelHeading>
              <ul className="divide-y divide-line">
                {page.children.map((c) => (
                  <li key={c.id} className="px-4 py-3 sm:px-5">
                    <Link href={`/departments/${c.ref}`} className={linkClass}>
                      {c.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <NotesPanel notes={d.notes} />
          <NextActionList
            tasks={tasks.filter((t) => t.status !== "cancelled")}
            today={todayIso()}
            members={members.filter((m) => m.active)}
            defaultOwnerId={access.memberId}
            link={{ departmentId: page.department.id }}
            canAdd={canEdit}
            editableIds={tasks
              .filter(
                (t) =>
                  can(access, "edit_any_record") ||
                  t.ownerId === access.memberId ||
                  t.createdBy === access.memberId,
              )
              .map((t) => t.id)}
          />
          <DocumentsPanel
            self={{ type: "department", id: page.department.id }}
            items={documents}
            canAttach={canEdit}
            canEditAny={can(access, "edit_any_record")}
            memberId={access.memberId}
            maxUploadMb={maxUploadMb}
          />
          <LinkedRecords
            self={{ type: "department", id: page.department.id }}
            items={linked.filter((l) => l.type !== "document")}
            allowedTypes={RECORD_TYPES.filter((t) => t !== "document")}
            canLink={canEdit}
          />
        </div>
        <div className="flex flex-col gap-5">
          <OutstandingItems
            commitments={page.commitments}
            questions={page.openQuestions}
          />
          <AssociatedInitiatives items={page.initiatives} />
          <CommunicationHistory
            items={page.communications}
            total={page.communicationTotal}
            moreHref={`/departments/${d.ref}?history=${historyLimit + HISTORY_PAGE_SIZE}#history`}
            showContact
          />
        </div>
      </div>
    </>
  );
}

export default function Page(props: {
  params: Promise<{ ref: string }>;
  searchParams: Promise<{ history?: string }>;
}) {
  return (
    <Suspense fallback={<RecordSkeleton />}>
      <Content params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
