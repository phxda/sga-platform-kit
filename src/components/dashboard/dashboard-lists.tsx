import Link from "next/link";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { formatDateShort, formatDateWeekday } from "@/lib/dates";
import { ledBy } from "@/lib/dashboard";
import type { Filters } from "@/lib/filters";
import { metricHref } from "@/lib/metric-links";
import type { Deadline, InitiativeBrief } from "@/server/queries/dashboard";

function leadNames(i: InitiativeBrief): string {
  const active = i.leads.filter((l) => l.active).map((l) => l.name);
  return ledBy(active) ?? "No lead";
}

/** The latest initiatives completed in the period, with their outcome. */
export function CompletedList({
  rows,
  filters,
}: {
  rows: InitiativeBrief[];
  filters: Filters;
}) {
  return (
    <Panel aria-labelledby="recently-completed">
      <PanelHeading
        id="recently-completed"
        aside={
          <Link
            prefetch={false}
            href={metricHref({ key: "initiatives_completed" }, filters, {
              view: "completed",
            })}
            className="font-medium text-ink-link hover:underline"
          >
            View all
          </Link>
        }
      >
        Recently completed
      </PanelHeading>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-table text-ink-muted sm:px-5">
          Initiatives completed in this period appear here with their outcome.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((item) => (
            <li
              key={item.id}
              className="flex items-start gap-3 px-4 py-3 hover:bg-surface-hover sm:px-5"
            >
              <span className="mt-1 text-status-done">
                <StatusGlyph kind="done" />
              </span>
              <div className="min-w-0 flex-1">
                <Link
                  prefetch={false}
                  href={`/initiatives/${item.ref}`}
                  className="text-body leading-snug font-medium break-words text-ink hover:underline"
                >
                  {item.title}
                </Link>
                <p className="flex flex-wrap gap-x-3 text-table text-ink-muted">
                  <RecordRef id={item.ref} />
                  <span>{leadNames(item)}</span>
                  <span>Outcome: {item.outcome ?? "Not set"}</span>
                </p>
              </div>
              {item.closedAt && (
                <span className="shrink-0 text-table text-ink-muted tabular-nums">
                  {formatDateShort(item.closedAt)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function kindOf(d: Deadline): string {
  if (d.kind === "initiative") return "Target date";
  if (d.task.initiative) return "Next action";
  if (d.task.communication) return "Follow-up";
  return "Task";
}

/** The next deadlines: open tasks by due date and open initiatives by target date. */
export function DeadlineList({ rows }: { rows: Deadline[] }) {
  return (
    <Panel aria-labelledby="upcoming-deadlines">
      <PanelHeading
        id="upcoming-deadlines"
        aside={
          <Link
            prefetch={false}
            href="/calendar"
            className="font-medium text-ink-link hover:underline"
          >
            Open calendar
          </Link>
        }
      >
        Upcoming deadlines
      </PanelHeading>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-table text-ink-muted sm:px-5">
          Due dates and target dates from today on appear here.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((d) => {
            const ref = d.kind === "task" ? d.task.ref : d.initiative.ref;
            const title = d.kind === "task" ? d.task.title : d.initiative.title;
            const href =
              d.kind === "initiative"
                ? `/initiatives/${d.initiative.ref}`
                : d.task.initiative
                  ? `/initiatives/${d.task.initiative.ref}`
                  : d.task.communication
                    ? `/communications/${d.task.communication.ref}`
                    : "/calendar";
            const owner =
              d.kind === "task" ? d.task.ownerName : leadNames(d.initiative);
            return (
              <li
                key={`${d.kind}-${ref}`}
                className="grid grid-cols-[5.25rem_1fr] gap-3 px-4 py-3 hover:bg-surface-hover sm:px-5"
              >
                <span className="pt-0.5 text-table font-semibold whitespace-nowrap text-ink tabular-nums">
                  {formatDateWeekday(d.date)}
                </span>
                <div className="min-w-0">
                  <Link
                    prefetch={false}
                    href={href}
                    className="text-body leading-snug font-medium break-words text-ink hover:underline"
                  >
                    {title}
                  </Link>
                  <p className="flex flex-wrap gap-x-3 text-table text-ink-muted">
                    <RecordRef id={ref} />
                    <span>{kindOf(d)}</span>
                    <span>{owner}</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
