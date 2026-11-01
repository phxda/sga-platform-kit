"use client";

import { useState, useTransition, type FormEvent } from "react";
import {
  buttonClass,
  controlClass,
  fieldClass,
  secondaryButtonClass,
} from "@/components/auth/auth-shell";
import { TIER_LABELS, TIERS, type Tier } from "@/lib/permissions";
import { POSITION_GROUPS, POSITION_GROUP_LABELS } from "@/lib/schemas/settings";
import { createPosition, updatePosition } from "@/server/actions/settings";
import { Notice, noticeFor, type NoticeState } from "./notice";

type PositionRow = {
  id: string;
  name: string;
  position_group: (typeof POSITION_GROUPS)[number];
  tier: Tier;
  requires_committee: boolean;
  requires_class_year: boolean;
  is_archived: boolean;
};

export function PositionsManager({ positions }: { positions: PositionRow[] }) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<NoticeState>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    start(async () => {
      const result = await createPosition({
        name: data.get("name"),
        group: data.get("group"),
        tier: data.get("tier"),
        requiresCommittee: data.get("requiresCommittee") === "on",
        requiresClassYear: data.get("requiresClassYear") === "on",
      });
      setErrors(result.ok ? {} : (result.error.fieldErrors ?? {}));
      setNotice(noticeFor(result, `Added ${String(data.get("name"))}.`));
      if (result.ok) form.reset();
    });
  }

  function change(
    id: string,
    patch: { tier?: Tier; archived?: boolean },
    text: string,
  ) {
    start(async () => {
      setNotice(noticeFor(await updatePosition({ id, ...patch }), text));
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <Notice notice={notice} />
      <section
        aria-labelledby="add-position"
        className="rounded-panel border border-line bg-surface p-4 sm:p-5"
      >
        <h2
          id="add-position"
          className="font-display text-section font-semibold"
        >
          Add a position
        </h2>
        <form
          onSubmit={onCreate}
          className="mt-4 flex flex-col gap-4"
          noValidate
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="position-name"
                className="text-table font-semibold"
              >
                Name
              </label>
              <input id="position-name" name="name" className={fieldClass} />
              {errors.name && (
                <p className="text-table text-ink-danger">{errors.name[0]}</p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="position-group"
                className="text-table font-semibold"
              >
                Group
              </label>
              <select
                id="position-group"
                name="group"
                className={fieldClass}
                defaultValue="senate_internal"
              >
                {POSITION_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {POSITION_GROUP_LABELS[g]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="position-tier"
                className="text-table font-semibold"
              >
                Tier
              </label>
              <select
                id="position-tier"
                name="tier"
                className={fieldClass}
                defaultValue="senator"
              >
                {TIERS.map((t) => (
                  <option key={t} value={t}>
                    {TIER_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap gap-5">
            <label className="flex items-center gap-2 text-body">
              <input type="checkbox" name="requiresCommittee" />
              Assigned with a committee
            </label>
            <label className="flex items-center gap-2 text-body">
              <input type="checkbox" name="requiresClassYear" />
              Assigned with a class year
            </label>
          </div>
          <div>
            <button type="submit" disabled={pending} className={buttonClass}>
              Add position
            </button>
          </div>
        </form>
      </section>

      <section aria-labelledby="all-positions">
        <h2
          id="all-positions"
          className="font-display text-section font-semibold"
        >
          Positions and tiers
        </h2>
        <p className="mt-1 text-table text-ink-muted">
          A tier decides what a position can do. A member with several positions
          gets the combined access.
        </p>
        <ul className="mt-3 divide-y divide-line rounded-panel border border-line bg-surface">
          {positions.map((position) => (
            <li
              key={position.id}
              data-testid="position-row"
              className="flex flex-wrap items-center gap-3 px-4 py-2.5"
            >
              <span className="min-w-48 flex-1 text-body font-semibold">
                {position.name}
                {position.is_archived && (
                  <span className="ml-2 text-table font-normal text-ink-muted">
                    (archived)
                  </span>
                )}
              </span>
              <span className="text-table text-ink-muted">
                {POSITION_GROUP_LABELS[position.position_group]}
              </span>
              <select
                aria-label={`Tier for ${position.name}`}
                value={position.tier}
                disabled={pending}
                onChange={(e) =>
                  change(
                    position.id,
                    { tier: e.target.value as Tier },
                    `${position.name} is now ${TIER_LABELS[e.target.value as Tier]}.`,
                  )
                }
                className={`${controlClass} w-auto`}
              >
                {TIERS.map((t) => (
                  <option key={t} value={t}>
                    {TIER_LABELS[t]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={pending}
                className={secondaryButtonClass}
                onClick={() =>
                  change(
                    position.id,
                    { archived: !position.is_archived },
                    position.is_archived
                      ? `${position.name} restored.`
                      : `${position.name} archived.`,
                  )
                }
              >
                {position.is_archived ? "Restore" : "Archive"}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
