import Link from "next/link";
import type { ReactNode } from "react";
import { RequestUpdateButton } from "@/components/initiatives/request-update-button";
import { buttonClass } from "@/components/ui/button";
import type { Assignee } from "@/components/ui/combobox";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusGlyph } from "@/components/ui/status-glyph";
import {
  ATTENTION_COPY,
  cardHref,
  createdAgo,
  dueLate,
  ledBy,
  noUpdateFor,
  openFor,
  sentAgo,
  type AttentionKey,
} from "@/lib/dashboard";
import type { Filters } from "@/lib/filters";
import { NEEDS_ATTENTION_KEYS } from "@/lib/metrics";
import {
  can,
  canEditInitiative,
  canRequestUpdate,
  type Access,
} from "@/lib/permissions";
import { ownerKey } from "@/lib/schemas/initiative";
import type {
  BlockerBrief,
  DashboardContext,
  InitiativeBrief,
  PendingCommunication,
} from "@/server/queries/dashboard";
import type { TaskRow } from "@/server/queries/tasks";
import { AssignOwnerButton } from "./assign-owner-button";

type Row = {
  key: string;
  ref: string;
  href: string;
  title: string;
  /** Who owns it: always shown, so the list answers "who owns it" on its own. */
  owner: ReactNode;
  age: string;
  escalated?: string;
  action: ReactNode;
};

export type AttentionData = {
  totals: Record<AttentionKey, number>;
  /** Overdue items that have escalated (D6). */
  escalated: Set<string>;
  overdue: InitiativeBrief[];
  blockers: BlockerBrief[];
  pending: PendingCommunication[];
  followUps: TaskRow[];
  unowned: InitiativeBrief[];
};

const initiativeHref = (ref: string) => `/initiatives/${ref}`;

function names(owners: InitiativeBrief["leads"]): string[] {
  return owners.map((o) => o.name);
}

/** Who leads it, or plainly that nobody does. */
function OwnerLine({
  initiative,
  after,
}: {
  initiative: InitiativeBrief;
  after?: string;
}) {
  const active = initiative.leads.filter((l) => l.active);
  const line = ledBy(names(active));
  return (
    <>
      {line ?? (
        <span className="font-semibold text-status-attention">No lead</span>
      )}
      {after && <>. {after}</>}
    </>
  );
}

export function NeedsAttention({
  data,
  filters,
  today,
  access,
  context,
  assignees,
}: {
  data: AttentionData;
  filters: Filters;
  today: string;
  access: Access;
  context: DashboardContext;
  assignees: Assignee[];
}) {
  const committeeIds = (id: string) =>
    context.myCommitteeInitiativeIds.has(id) ? access.leadCommitteeIds : [];

  function requestAction(initiative: {
    id: string;
    ref: string;
    title: string;
  }) {
    if (
      !canRequestUpdate(access, { committeeIds: committeeIds(initiative.id) })
    )
      return null;
    if (context.requestedIds.has(initiative.id))
      return (
        <span className="text-table whitespace-nowrap text-ink-muted">
          Update requested
        </span>
      );
    return (
      <RequestUpdateButton
        initiativeId={initiative.id}
        initiativeRef={initiative.ref}
        title={initiative.title}
        size="sm"
        variant="ghost"
        nameRecord
      />
    );
  }

  function assignAction(initiative: InitiativeBrief) {
    const owners = [...initiative.leads, ...initiative.supporters];
    const allowed = canEditInitiative(access, {
      originatingMemberId: initiative.originatingMemberId,
      memberOwnerIds: owners
        .filter((o) => o.kind === "member")
        .map((o) => o.id),
      committeeOwnerIds: owners
        .filter((o) => o.kind === "committee")
        .map((o) => o.id),
      committeeIds: committeeIds(initiative.id),
    });
    if (!allowed) return null;
    const key = (o: InitiativeBrief["leads"][number]) =>
      ownerKey({ kind: o.kind, id: o.id });
    return (
      <AssignOwnerButton
        initiativeId={initiative.id}
        initiativeRef={initiative.ref}
        title={initiative.title}
        formerLeads={initiative.leads.map(key)}
        supporters={initiative.supporters.map(key)}
        assignees={assignees}
      />
    );
  }

  const rows: Record<AttentionKey, Row[]> = {
    overdue_updates: data.overdue.map((i) => ({
      key: i.id,
      ref: i.ref,
      href: initiativeHref(i.ref),
      title: i.title,
      owner: <OwnerLine initiative={i} />,
      age: noUpdateFor(i.lastUpdateAt, today),
      escalated: data.escalated.has(i.id) ? "Escalated" : undefined,
      action: requestAction(i),
    })),
    blockers_open: data.blockers.flatMap((b) =>
      b.initiative
        ? [
            {
              key: b.id,
              ref: b.initiative.ref,
              href: initiativeHref(b.initiative.ref),
              title: b.description,
              owner: (
                <>
                  <OwnerLine initiative={b.initiative} />. On{" "}
                  {b.initiative.title}
                </>
              ),
              age: openFor(b.raisedAt, today),
              escalated: b.needsLeadership ? "Needs Leadership" : undefined,
              action: requestAction(b.initiative),
            },
          ]
        : [],
    ),
    communications_pending: data.pending.map((c) => ({
      key: c.id,
      ref: c.ref,
      href: `/communications/${c.ref}`,
      title: c.subject,
      owner: (
        <>
          {c.responsible} to {c.contact}
          {c.department && <>, {c.department}</>}
        </>
      ),
      age: sentAgo(c.occurredAt, today),
      action: (
        <Link
          prefetch={false}
          href={`/communications/${c.ref}#responses`}
          className={buttonClass("ghost", "sm")}
          aria-label={`${can(access, "log_records") ? "Log response" : "Open"}: ${c.ref}`}
        >
          {can(access, "log_records") ? "Log response" : "Open"}
        </Link>
      ),
    })),
    followups_overdue: data.followUps.map((t) => ({
      key: t.id,
      ref: t.ref,
      href: t.initiative
        ? initiativeHref(t.initiative.ref)
        : t.communication
          ? `/communications/${t.communication.ref}`
          : "/calendar",
      title: t.title,
      owner: (
        <>
          {t.ownerName}
          {t.initiative && <>, for {t.initiative.ref}</>}
          {!t.initiative && t.communication && (
            <>, from {t.communication.ref}</>
          )}
        </>
      ),
      age: dueLate(t.dueDate, today),
      escalated: data.escalated.has(t.id) ? "Escalated" : undefined,
      action: t.initiative ? requestAction(t.initiative) : null,
    })),
    unowned: data.unowned.map((i) => {
      const former = i.leads.filter((l) => !l.active).map((l) => l.name);
      return {
        key: i.id,
        ref: i.ref,
        href: initiativeHref(i.ref),
        title: i.title,
        owner: (
          <OwnerLine
            initiative={i}
            after={
              former.length
                ? `Former lead ${former.join(", ")} is no longer active`
                : `Started by ${i.originator}`
            }
          />
        ),
        age: createdAgo(i.createdAt, today),
        action: assignAction(i),
      };
    }),
  };

  const total = NEEDS_ATTENTION_KEYS.reduce(
    (sum, key) => sum + data.totals[key],
    0,
  );

  return (
    <Panel aria-labelledby="needs-attention">
      <PanelHeading
        id="needs-attention"
        aside={
          <span className="tabular-nums">
            {total} {total === 1 ? "item" : "items"}
          </span>
        }
      >
        Needs attention
      </PanelHeading>
      <div className="divide-y divide-line">
        {NEEDS_ATTENTION_KEYS.map((key) => {
          const copy = ATTENTION_COPY[key];
          const list = rows[key];
          const count = data.totals[key];
          return (
            <section
              key={key}
              aria-labelledby={`group-${key}`}
              data-testid="attention-group"
              data-metric={key}
            >
              <div className="flex items-baseline justify-between gap-3 bg-surface-sunken px-4 py-2 sm:px-5">
                <h3
                  id={`group-${key}`}
                  className="text-table font-semibold text-ink"
                >
                  {copy.label}
                  <span
                    className="ml-2 font-normal text-ink-muted tabular-nums"
                    data-testid="group-count"
                  >
                    {count}
                  </span>
                </h3>
                {count > list.length && (
                  <Link
                    prefetch={false}
                    href={cardHref(key, filters)}
                    className="shrink-0 text-table font-medium whitespace-nowrap text-ink-link hover:underline"
                  >
                    Show all {count}
                  </Link>
                )}
              </div>
              {list.length === 0 ? (
                <p className="px-4 py-3 text-table text-ink-muted sm:px-5">
                  {copy.empty}
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {list.map((row) => (
                    <li
                      key={row.key}
                      data-testid="attention-row"
                      className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-surface-hover sm:px-5 lg:grid-cols-[5.5rem_1fr_auto_auto]"
                    >
                      <RecordRef
                        id={row.ref}
                        className="col-span-2 lg:col-span-1"
                      />
                      <div className="col-span-2 min-w-0 lg:col-span-1">
                        <Link
                          prefetch={false}
                          href={row.href}
                          className="block text-body leading-snug font-medium break-words text-ink hover:underline"
                        >
                          {row.title}
                        </Link>
                        <p
                          className="text-table break-words text-ink-muted"
                          data-testid="attention-owner"
                        >
                          {row.owner}
                        </p>
                      </div>
                      <div className="flex flex-col items-start text-table lg:items-end">
                        <span className="text-ink-muted tabular-nums">
                          {row.age}
                        </span>
                        {row.escalated && (
                          <span className="inline-flex items-center gap-1 font-semibold text-status-attention">
                            <StatusGlyph kind="attention" size={13} />
                            {row.escalated}
                          </span>
                        )}
                      </div>
                      <div className="justify-self-end">
                        {row.action ?? (
                          // Nothing this person can do from here: open the record.
                          <Link
                            prefetch={false}
                            href={row.href}
                            className={buttonClass("ghost", "sm")}
                            aria-label={`Open ${row.ref}`}
                          >
                            Open
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </Panel>
  );
}
