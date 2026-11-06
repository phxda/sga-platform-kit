import Link from "next/link";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { formatDate } from "@/lib/dates";
import type { MyPendingMinutes as Row } from "@/server/queries/minutes";

/**
 * My Work: minutes the member uploaded whose suggested tasks and initiatives still wait for
 * a decision. Shows nothing at all when there are none, so most members never see it.
 */
export function MyPendingMinutes({ rows }: { rows: Row[] }) {
  if (rows.length === 0) return null;
  const total = rows.reduce((n, m) => n + m.pending, 0);
  return (
    <Panel aria-labelledby="my-minutes">
      <PanelHeading
        id="my-minutes"
        aside={<span className="tabular-nums">{total} to review</span>}
      >
        Minutes to review
      </PanelHeading>
      <ul data-testid="my-minutes" className="divide-y divide-line">
        {rows.map((m) => (
          <li
            key={m.id}
            data-testid="my-minutes-row"
            className="flex flex-col gap-1 px-4 py-3 sm:px-5"
          >
            <Link
              href={`/minutes/${m.id}`}
              className="text-body font-medium break-words text-ink-link hover:underline"
            >
              {m.title}
            </Link>
            <p className="text-caption text-ink-muted">
              {m.committeeName} · meeting {formatDate(m.meetingDate)} ·{" "}
              <span className="tabular-nums">{m.pending}</span>{" "}
              {m.pending === 1 ? "suggestion" : "suggestions"} waiting
            </p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
