"use client";

import { useState, useTransition, type FormEvent } from "react";
import {
  buttonClass,
  fieldClass,
  secondaryButtonClass,
} from "@/components/auth/auth-shell";
import type { ConfigListEntry, ConfigListSpec } from "@/lib/config-lists";
import {
  createListEntry,
  deleteListEntry,
  reorderList,
  setListDefault,
  setListEntryArchived,
  updateListEntry,
} from "@/server/actions/config-lists";
import { reassignAndDeleteEntry } from "@/server/actions/settings";
import { Notice, noticeFor, type NoticeState } from "./notice";

/** One editable list: add, rename, change kind, reorder, archive, delete or reassign. */
export function ListEditor({
  spec,
  entries,
  usage,
  committees,
}: {
  spec: ConfigListSpec;
  entries: ConfigListEntry[];
  usage: Record<string, number>;
  committees: { id: string; name: string }[];
}) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<NoticeState>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [reassigning, setReassigning] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const headingId = `list-${spec.key}`;

  function run<T>(
    action: Promise<import("@/lib/action-result").ActionResult<T>>,
    text: string,
    after?: () => void,
  ) {
    start(async () => {
      const result = await action;
      setNotice(noticeFor(result, text));
      if (result.ok) after?.();
    });
  }

  function onAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const label = String(data.get("label") ?? "");
    run(
      createListEntry({
        list: spec.key,
        label,
        ...(spec.kinds && { kind: data.get("kind") }),
        ...(spec.hasDescription && {
          description: data.get("description") || null,
        }),
        ...(spec.hasCommittee && {
          committeeId: data.get("committeeId") || null,
        }),
      }),
      `Added ${label.trim()}.`,
      () => form.reset(),
    );
  }

  function move(index: number, by: -1 | 1) {
    const ids = entries.map((e) => e.id);
    const other = index + by;
    if (other < 0 || other >= ids.length) return;
    [ids[index], ids[other]] = [ids[other]!, ids[index]!];
    run(reorderList({ list: spec.key, ids }), "Order saved.");
  }

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-panel border border-line bg-surface p-5"
    >
      <h2 id={headingId} className="font-display text-section font-bold">
        {spec.title}
      </h2>
      <div className="mt-3">
        <Notice notice={notice} />
      </div>
      <ul className="mt-2 divide-y divide-line">
        {entries.map((entry, index) => {
          const uses = usage[entry.id] ?? 0;
          const others = entries.filter(
            (e) => e.id !== entry.id && !e.isArchived,
          );
          return (
            <li
              key={entry.id}
              data-testid="list-entry"
              className="flex flex-col gap-2 py-2.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                {editing === entry.id ? (
                  <form
                    className="flex items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const label = String(
                        new FormData(e.currentTarget).get("label"),
                      );
                      run(
                        updateListEntry({
                          list: spec.key,
                          id: entry.id,
                          label,
                        }),
                        `Renamed to ${label.trim()}.`,
                        () => setEditing(null),
                      );
                    }}
                  >
                    <input
                      name="label"
                      aria-label={`New name for ${entry.label}`}
                      defaultValue={entry.label}
                      className={`${fieldClass} w-auto`}
                    />
                    <button
                      type="submit"
                      disabled={pending}
                      className={secondaryButtonClass}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      onClick={() => setEditing(null)}
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <span className="min-w-40 text-body font-semibold">
                      {entry.label}
                      {entry.isDefault && (
                        <span className="ml-2 text-table font-normal text-ink-muted">
                          (default)
                        </span>
                      )}
                      {entry.isArchived && (
                        <span className="ml-2 text-table font-normal text-ink-muted">
                          (archived)
                        </span>
                      )}
                    </span>
                    {spec.kinds && (
                      <select
                        aria-label={`Kind for ${entry.label}`}
                        value={entry.kind ?? ""}
                        disabled={pending}
                        onChange={(e) =>
                          run(
                            updateListEntry({
                              list: spec.key,
                              id: entry.id,
                              kind: e.target.value,
                            }),
                            `${entry.label} kind saved.`,
                          )
                        }
                        className={`${fieldClass} w-auto`}
                      >
                        {spec.kinds.map((k) => (
                          <option key={k.value} value={k.value}>
                            {k.label}
                          </option>
                        ))}
                      </select>
                    )}
                    <span className="text-table text-ink-muted">
                      {uses === 0
                        ? "Not used"
                        : `Used by ${uses} record${uses === 1 ? "" : "s"}`}
                    </span>
                  </>
                )}
              </div>
              {editing !== entry.id && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={pending || index === 0}
                    className={secondaryButtonClass}
                    aria-label={`Move ${entry.label} up`}
                    onClick={() => move(index, -1)}
                  >
                    Up
                  </button>
                  <button
                    type="button"
                    disabled={pending || index === entries.length - 1}
                    className={secondaryButtonClass}
                    aria-label={`Move ${entry.label} down`}
                    onClick={() => move(index, 1)}
                  >
                    Down
                  </button>
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    aria-label={`Rename ${entry.label}`}
                    onClick={() => setEditing(entry.id)}
                  >
                    Rename
                  </button>
                  {spec.hasDefault &&
                    !entry.isDefault &&
                    !entry.isArchived &&
                    !spec.closedKinds?.includes(entry.kind ?? "") && (
                      <button
                        type="button"
                        disabled={pending}
                        className={secondaryButtonClass}
                        aria-label={`Make ${entry.label} the default`}
                        onClick={() =>
                          run(
                            setListDefault({ list: spec.key, id: entry.id }),
                            `${entry.label} is now the default.`,
                          )
                        }
                      >
                        Make default
                      </button>
                    )}
                  {!entry.isDefault && (
                    <button
                      type="button"
                      disabled={pending}
                      className={secondaryButtonClass}
                      aria-label={`${entry.isArchived ? "Restore" : "Archive"} ${entry.label}`}
                      onClick={() =>
                        run(
                          setListEntryArchived({
                            list: spec.key,
                            id: entry.id,
                            archived: !entry.isArchived,
                          }),
                          `${entry.label} ${entry.isArchived ? "restored" : "archived"}.`,
                        )
                      }
                    >
                      {entry.isArchived ? "Restore" : "Archive"}
                    </button>
                  )}
                  {uses === 0 && !entry.isDefault && (
                    <button
                      type="button"
                      disabled={pending}
                      className={secondaryButtonClass}
                      aria-label={`Delete ${entry.label}`}
                      onClick={() =>
                        run(
                          deleteListEntry({ list: spec.key, id: entry.id }),
                          `${entry.label} deleted.`,
                        )
                      }
                    >
                      Delete
                    </button>
                  )}
                  {uses > 0 && (
                    <button
                      type="button"
                      disabled={pending}
                      className={secondaryButtonClass}
                      aria-label={`Reassign and delete ${entry.label}`}
                      onClick={() => {
                        setReassigning(
                          reassigning === entry.id ? null : entry.id,
                        );
                        setTarget("");
                      }}
                    >
                      Reassign and delete
                    </button>
                  )}
                </div>
              )}
              {reassigning === entry.id && (
                <div className="flex flex-wrap items-center gap-2 rounded-control border border-line p-3">
                  <p className="w-full text-table text-ink-muted">
                    {entry.label} is used by {uses} record
                    {uses === 1 ? "" : "s"}. Move them to another {spec.noun},
                    then delete {entry.label}.
                  </p>
                  <select
                    aria-label={`Move records from ${entry.label} to`}
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    className={`${fieldClass} w-auto`}
                  >
                    <option value="">Choose a {spec.noun}</option>
                    {others.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={pending || !target}
                    className={buttonClass}
                    onClick={() =>
                      run(
                        reassignAndDeleteEntry({
                          list: spec.key,
                          id: entry.id,
                          targetId: target,
                        }),
                        `Moved the records and deleted ${entry.label}.`,
                        () => setReassigning(null),
                      )
                    }
                  >
                    Move records and delete
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <form
        onSubmit={onAdd}
        className="mt-4 flex flex-wrap items-end gap-3"
        noValidate
      >
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${spec.key}-new`}
            className="text-table font-semibold"
          >
            New {spec.noun}
          </label>
          <input
            id={`${spec.key}-new`}
            name="label"
            className={`${fieldClass} w-56`}
          />
        </div>
        {spec.kinds && (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`${spec.key}-kind`}
              className="text-table font-semibold"
            >
              Kind
            </label>
            <select
              id={`${spec.key}-kind`}
              name="kind"
              className={`${fieldClass} w-auto`}
            >
              {spec.kinds.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </div>
        )}
        {spec.hasCommittee && (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`${spec.key}-committee`}
              className="text-table font-semibold"
            >
              Committee
            </label>
            <select
              id={`${spec.key}-committee`}
              name="committeeId"
              className={`${fieldClass} w-auto`}
            >
              <option value="">None</option>
              {committees.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {spec.hasDescription && (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`${spec.key}-desc`}
              className="text-table font-semibold"
            >
              Description (optional)
            </label>
            <input
              id={`${spec.key}-desc`}
              name="description"
              className={`${fieldClass} w-64`}
            />
          </div>
        )}
        <button type="submit" disabled={pending} className={buttonClass}>
          Add {spec.noun}
        </button>
      </form>
    </section>
  );
}
