import Link from "next/link";
import { csvHref, ExportLink } from "@/components/exports/export-link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/dates";
import type { MinutesListRow } from "@/server/queries/minutes";

/**
 * A committee's minutes, newest meeting first, each with where its review stands and the
 * records it produced (initiatives link to their pages; tasks show their ID).
 */
export function MinutesList({
  committeeId,
  rows,
  canUpload,
}: {
  committeeId: string;
  rows: MinutesListRow[];
  canUpload: boolean;
}) {
  const upload = canUpload ? (
    <Link
      href={`/minutes/new?committee=${committeeId}`}
      className={buttonClass("primary", "sm")}
    >
      Upload minutes
    </Link>
  ) : null;
  return (
    <Panel aria-labelledby="committee-minutes">
      <PanelHeading
        id="committee-minutes"
        aside={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="tabular-nums">{rows.length}</span>
            {rows.length > 0 && (
              <ExportLink
                href={csvHref("minutes", `committee=${committeeId}`)}
                size="sm"
                data-testid="export-minutes-csv"
              />
            )}
            {upload}
          </span>
        }
      >
        Minutes
      </PanelHeading>
      {rows.length === 0 ? (
        <EmptyState title="No minutes yet" action={upload}>
          {canUpload
            ? "Upload a meeting's minutes and the action items in them are suggested for you to accept."
            : "Minutes uploaded for this committee show here."}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((m) => (
            <li
              key={m.id}
              data-testid="minutes-row"
              className="flex flex-col gap-2 px-4 py-3 sm:px-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`/minutes/${m.id}`}
                  className="font-medium text-ink-link hover:underline"
                >
                  {m.title}
                </Link>
                {m.status === "reviewed" ? (
                  <StatusBadge kind="done" label="Reviewed" size="sm" />
                ) : (
                  <StatusBadge
                    kind="attention"
                    label="Needs review"
                    size="sm"
                  />
                )}
              </div>
              <p className="text-caption text-ink-muted">
                Meeting {formatDate(m.meetingDate)}
                {m.uploadedByName ? ` · uploaded by ${m.uploadedByName}` : ""}
                {" · "}
                <span className="tabular-nums">{m.pending}</span> to review,{" "}
                <span className="tabular-nums">{m.accepted}</span> accepted,{" "}
                <span className="tabular-nums">{m.rejected}</span> rejected
              </p>
              {m.records.length > 0 && (
                <ul
                  aria-label={`Records from ${m.title}`}
                  className="flex flex-col gap-0.5 text-table"
                >
                  {m.records.map((r) => (
                    <li key={r.suggestionId} data-testid="minutes-record">
                      <RecordRef
                        id={r.ref}
                        href={
                          r.type === "initiative"
                            ? `/initiatives/${r.ref}`
                            : undefined
                        }
                      />{" "}
                      <span className="text-ink">{r.title}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
