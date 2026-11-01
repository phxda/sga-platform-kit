"use client";

import { useState, useTransition } from "react";
import { fieldClass, secondaryButtonClass } from "@/components/auth/auth-shell";
import { assignPosition, removeAssignment } from "@/server/actions/settings";
import { Notice, noticeFor, type NoticeState } from "./notice";

type PositionOption = {
  id: string;
  name: string;
  requires_committee: boolean;
  requires_class_year: boolean;
};

export function MemberAssignments({
  members,
  assignments,
  positions,
  committees,
}: {
  members: { id: string; name: string | null; email: string; status: string }[];
  assignments: { id: string; memberId: string; label: string }[];
  positions: PositionOption[];
  committees: { id: string; name: string }[];
}) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<NoticeState>(null);
  const [draft, setDraft] = useState<
    Record<
      string,
      { positionId: string; committeeId: string; classYear: string }
    >
  >({});

  const active = members.filter((m) => m.status === "active");

  function patch(memberId: string, change: Partial<(typeof draft)[string]>) {
    setDraft((d) => ({
      ...d,
      [memberId]: {
        ...{ positionId: "", committeeId: "", classYear: "" },
        ...(d[memberId] ?? {}),
        ...change,
      },
    }));
  }

  return (
    <section
      aria-labelledby="assignments-heading"
      className="rounded-panel border border-line bg-surface p-5"
    >
      <h2
        id="assignments-heading"
        className="font-display text-section font-bold"
      >
        Positions held
      </h2>
      <p className="mt-1 text-table text-ink-muted">
        Assign or remove positions for active members. Removing ends the
        assignment today; the history stays.
      </p>
      <div className="mt-3">
        <Notice notice={notice} />
      </div>
      <ul className="mt-2 flex flex-col divide-y divide-line">
        {active.map((member) => {
          const mine = assignments.filter((a) => a.memberId === member.id);
          const d = draft[member.id] ?? {
            positionId: "",
            committeeId: "",
            classYear: "",
          };
          const chosen = positions.find((p) => p.id === d.positionId);
          const name = member.name ?? member.email;
          return (
            <li
              key={member.id}
              data-testid="assignment-row"
              className="flex flex-col gap-2 py-3"
            >
              <div className="text-body font-semibold">{name}</div>
              <ul className="flex flex-wrap gap-2">
                {mine.length === 0 && (
                  <li className="text-table text-ink-muted">No positions</li>
                )}
                {mine.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center gap-2 rounded-control border border-line px-2 py-1 text-table"
                  >
                    {a.label}
                    <button
                      type="button"
                      disabled={pending}
                      aria-label={`Remove ${a.label} from ${name}`}
                      className="text-ink-link underline"
                      onClick={() =>
                        start(async () => {
                          setNotice(
                            noticeFor(
                              await removeAssignment({ assignmentId: a.id }),
                              `Removed ${a.label} from ${name}.`,
                            ),
                          );
                        })
                      }
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Position to assign to ${name}`}
                  value={d.positionId}
                  onChange={(e) =>
                    patch(member.id, { positionId: e.target.value })
                  }
                  className={`${fieldClass} w-auto`}
                >
                  <option value="">Choose a position</option>
                  {positions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {chosen?.requires_committee && (
                  <select
                    aria-label={`Committee for ${name}`}
                    value={d.committeeId}
                    onChange={(e) =>
                      patch(member.id, { committeeId: e.target.value })
                    }
                    className={`${fieldClass} w-auto`}
                  >
                    <option value="">Choose a committee</option>
                    {committees.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
                {chosen?.requires_class_year && (
                  <input
                    aria-label={`Class year for ${name}`}
                    inputMode="numeric"
                    placeholder="Class year, e.g. 2028"
                    value={d.classYear}
                    onChange={(e) =>
                      patch(member.id, { classYear: e.target.value })
                    }
                    className={`${fieldClass} w-auto`}
                  />
                )}
                <button
                  type="button"
                  disabled={pending || !d.positionId}
                  className={secondaryButtonClass}
                  onClick={() =>
                    start(async () => {
                      const result = await assignPosition({
                        memberId: member.id,
                        positionId: d.positionId,
                        committeeId: d.committeeId || undefined,
                        classYear: d.classYear || undefined,
                      });
                      setNotice(
                        noticeFor(
                          result,
                          `Assigned ${chosen?.name} to ${name}.`,
                        ),
                      );
                      if (result.ok) {
                        setDraft((all) => {
                          const next = { ...all };
                          delete next[member.id];
                          return next;
                        });
                      }
                    })
                  }
                >
                  Assign
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
