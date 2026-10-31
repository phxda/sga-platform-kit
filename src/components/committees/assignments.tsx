import Link from "next/link";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDateShort } from "@/lib/dates";
import type { StatusKind } from "@/lib/status-kinds";
import type { MemberAssignments } from "@/server/queries/committees";

/**
 * Each committee member with the open initiatives they lead or support and their open next
 * actions, for the committee's leads and Leadership (D4).
 */
export function Assignments({
  members,
  assignments,
  statusOf,
}: {
  members: { id: string; name: string }[];
  assignments: Map<string, MemberAssignments>;
  statusOf: (id: string) => { label: string; kind: StatusKind } | null;
}) {
  return (
    <Panel aria-labelledby="committee-assignments">
      <PanelHeading id="committee-assignments">Assignments</PanelHeading>
      {members.length === 0 ? (
        <p className="px-4 py-4 text-table text-ink-muted sm:px-5">
          Members assigned to this committee appear here with their open work.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {members.map((m) => {
            const a = assignments.get(m.id);
            const initiatives = a?.initiatives ?? [];
            const actions = a?.actions ?? [];
            return (
              <li
                key={m.id}
                data-testid="assignment-member"
                className="flex flex-col gap-3 px-4 py-4 sm:px-5"
              >
                <h3 className="font-semibold text-ink">
                  <Link
                    href={`/members/${m.id}`}
                    className="text-ink-link underline"
                  >
                    {m.name}
                  </Link>
                </h3>
                <div className="grid gap-4 lg:grid-cols-2">
                  <section aria-label={`${m.name}: initiatives`}>
                    <h4 className="text-table font-medium text-ink-muted">
                      Initiatives ({initiatives.length})
                    </h4>
                    {initiatives.length === 0 ? (
                      <p className="mt-1 text-table text-ink-muted">
                        No open initiatives.
                      </p>
                    ) : (
                      <ul className="mt-1 flex flex-col gap-2">
                        {initiatives.map((i) => {
                          const status = statusOf(i.statusId);
                          return (
                            <li
                              key={`${i.id}-${i.role}`}
                              className="flex flex-col gap-1"
                            >
                              <Link
                                href={`/initiatives/${i.ref}`}
                                className="leading-snug font-medium break-words text-ink hover:underline"
                              >
                                {i.title}
                              </Link>
                              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-table text-ink-muted">
                                <RecordRef id={i.ref} />
                                <span>
                                  {i.role === "lead" ? "Lead" : "Supporter"}
                                </span>
                                <span>Due {formatDateShort(i.targetDate)}</span>
                                {status && (
                                  <StatusBadge
                                    kind={status.kind}
                                    label={status.label}
                                    size="sm"
                                  />
                                )}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                  <section aria-label={`${m.name}: next actions`}>
                    <h4 className="text-table font-medium text-ink-muted">
                      Next actions ({actions.length})
                    </h4>
                    {actions.length === 0 ? (
                      <p className="mt-1 text-table text-ink-muted">
                        No open next actions.
                      </p>
                    ) : (
                      <ul className="mt-1 flex flex-col gap-2">
                        {actions.map((t) => (
                          <li key={t.id} className="flex flex-col gap-1">
                            <span className="leading-snug break-words text-ink">
                              {t.title}
                            </span>
                            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-table text-ink-muted">
                              <RecordRef id={t.ref} />
                              <span>Due {formatDateShort(t.dueDate)}</span>
                              {t.initiative && (
                                <Link
                                  href={`/initiatives/${t.initiative.ref}`}
                                  className="text-ink-link hover:underline"
                                >
                                  {t.initiative.ref}
                                </Link>
                              )}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
