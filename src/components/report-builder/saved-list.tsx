import Link from "next/link";
import { TableScroll, Th } from "@/components/reports/report-parts";
import { BUILDER_PATH } from "@/components/reports/report-tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { formatDate } from "@/lib/dates";
import type { SavedReport } from "@/server/queries/report-builder";

/** Every saved report the member can open: name, who saved it, when it last changed. */
export function SavedReportList({
  reports,
  currentId,
}: {
  reports: SavedReport[];
  currentId?: string;
}) {
  return (
    <Panel aria-labelledby="saved-reports-heading" className="print:hidden">
      <PanelHeading
        id="saved-reports-heading"
        aside={
          currentId ? (
            <Link
              href={BUILDER_PATH}
              className="rounded-control font-semibold text-ink-link hover:underline"
            >
              New report
            </Link>
          ) : undefined
        }
      >
        Saved reports
      </PanelHeading>
      {reports.length === 0 ? (
        <EmptyState title="No saved reports yet">
          Build a report above and save it to open it again with one click.
          Everyone with Reports and Analytics can open saved reports.
        </EmptyState>
      ) : (
        <div className="px-4 py-3 sm:px-5">
          <TableScroll minWidth="22rem">
            <caption className="sr-only">Saved reports</caption>
            <thead>
              <tr className="border-b border-line text-ink-muted">
                <Th>Name</Th>
                <Th>Saved by</Th>
                <Th last>Last changed</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {reports.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="py-1.5 pr-3 font-normal">
                    <Link
                      href={`${BUILDER_PATH}/${r.id}`}
                      aria-current={r.id === currentId ? "page" : undefined}
                      className="rounded-control text-ink-link hover:underline aria-[current=page]:font-semibold aria-[current=page]:text-ink"
                    >
                      {r.name}
                    </Link>
                  </th>
                  <td className="py-1.5 pr-3 text-ink-muted">{r.ownerName}</td>
                  <td className="py-1.5 text-ink-muted tabular-nums">
                    {formatDate(r.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableScroll>
        </div>
      )}
    </Panel>
  );
}
