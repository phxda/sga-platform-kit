import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { RemoveMinutes } from "@/components/minutes/remove-minutes";
import { ReviewMinutes } from "@/components/minutes/review-minutes";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate, formatDateTime } from "@/lib/dates";
import { defaultCategoryId } from "@/lib/minutes";
import { can } from "@/lib/permissions";
import { getInitiativeFormOptions } from "@/server/queries/initiatives";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { getMinutesReview } from "@/server/queries/minutes";
import { RecordSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Minutes · SGA Platform" };

async function Content({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const parsed = z.guid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const [minutes, access] = await Promise.all([
    getMinutesReview(parsed.data),
    getMyAccess(),
  ]);
  if (!minutes) notFound();
  const [members, options] = await Promise.all([
    getMemberDirectory(),
    getInitiativeFormOptions(),
  ]);
  return (
    <>
      <Breadcrumb
        items={[
          { label: "All committees", href: "/committees?all=1" },
          {
            label: minutes.committeeName,
            href: `/committees/${minutes.committeeId}?tab=minutes`,
          },
          { label: minutes.title },
        ]}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="font-display text-title font-semibold">
          {minutes.title}
        </h1>
        {can(access, "edit_any_record") && (
          <RemoveMinutes
            minutesId={minutes.id}
            title={minutes.title}
            hasFile={minutes.source.kind === "file"}
            suggestionCount={minutes.suggestions.length}
            acceptedCount={
              minutes.suggestions.filter((s) => s.status === "accepted").length
            }
          />
        )}
      </div>
      <dl className="mt-3 grid max-w-2xl gap-x-6 gap-y-1 text-table sm:grid-cols-[max-content_1fr]">
        <dt className="text-ink-muted">Committee</dt>
        <dd>
          <Link
            href={`/committees/${minutes.committeeId}?tab=minutes`}
            className="font-medium text-ink-link hover:underline"
          >
            {minutes.committeeName}
          </Link>
        </dd>
        <dt className="text-ink-muted">Meeting</dt>
        <dd>{formatDate(minutes.meetingDate)}</dd>
        <dt className="text-ink-muted">Uploaded</dt>
        <dd>
          {formatDateTime(minutes.createdAt)}
          {minutes.uploadedByName ? ` by ${minutes.uploadedByName}` : ""}
        </dd>
        <dt className="text-ink-muted">Source</dt>
        <dd>
          {minutes.source.kind === "file" ? (
            minutes.source.url ? (
              <a
                href={minutes.source.url}
                className="font-medium text-ink-link hover:underline"
              >
                {minutes.source.fileName}
              </a>
            ) : (
              minutes.source.fileName
            )
          ) : (
            "Pasted text"
          )}
        </dd>
        <dt className="text-ink-muted">Review</dt>
        <dd>
          {minutes.status === "reviewed" ? (
            <StatusBadge kind="done" label="Reviewed" size="sm" />
          ) : (
            <StatusBadge kind="attention" label="Needs review" size="sm" />
          )}
        </dd>
      </dl>
      <div className="mt-5">
        <ReviewMinutes
          minutes={minutes}
          members={members
            .filter((m) => m.active)
            .map((m) => ({ id: m.id, name: m.name }))}
          assignees={options.assignees}
          categories={options.categories.map((c) => ({
            id: c.id,
            label: c.label,
          }))}
          fallbackCategoryId={defaultCategoryId(
            options.categories,
            minutes.committeeId,
          )}
          canDecide={can(access, "log_records")}
        />
      </div>
    </>
  );
}

export default function Page(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<RecordSkeleton />}>
      <Content params={props.params} />
    </Suspense>
  );
}
