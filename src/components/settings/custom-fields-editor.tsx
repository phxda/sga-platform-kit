"use client";

import { useState, useTransition, type FormEvent } from "react";
import {
  buttonClass,
  controlClass,
  fieldClass,
  secondaryButtonClass,
} from "@/components/auth/auth-shell";
import {
  CUSTOM_FIELD_ENTITIES,
  CUSTOM_FIELD_ENTITY_LABELS,
  CUSTOM_FIELD_TYPE_LABELS,
  CUSTOM_FIELD_TYPES,
  SELECT_TYPES,
  type CustomFieldDef,
  type CustomFieldEntity,
  type CustomFieldType,
} from "@/lib/custom-fields/types";
import {
  createCustomField,
  deleteCustomField,
  reorderCustomFields,
  setCustomFieldArchived,
  updateCustomField,
} from "@/server/actions/custom-fields";
import { Notice, noticeFor, type NoticeState } from "./notice";

export function CustomFieldsEditor({ defs }: { defs: CustomFieldDef[] }) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<NoticeState>(null);
  const [type, setType] = useState<CustomFieldType>("short_text");
  const [editing, setEditing] = useState<string | null>(null);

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
      createCustomField({
        entity: data.get("entity"),
        label,
        fieldType: type,
        required: data.get("required") === "on",
        helpText: data.get("helpText") || undefined,
        options: SELECT_TYPES.includes(type)
          ? String(data.get("options") ?? "")
              .split(",")
              .map((o) => o.trim())
              .filter(Boolean)
              .map((o) => ({ label: o }))
          : [],
      }),
      `Added ${label.trim()}. It shows on its forms, tables and filters now.`,
      () => form.reset(),
    );
  }

  function move(entityDefs: CustomFieldDef[], index: number, by: -1 | 1) {
    const ids = entityDefs.map((d) => d.id);
    const other = index + by;
    if (other < 0 || other >= ids.length) return;
    [ids[index], ids[other]] = [ids[other]!, ids[index]!];
    run(reorderCustomFields({ ids }), "Order saved.");
  }

  return (
    <div className="flex flex-col gap-6">
      <Notice notice={notice} />
      <section
        aria-labelledby="add-field"
        className="rounded-panel border border-line bg-surface p-4 sm:p-5"
      >
        <h2 id="add-field" className="font-display text-section font-semibold">
          Add a field
        </h2>
        <form
          onSubmit={onAdd}
          className="mt-4 flex flex-wrap items-end gap-3"
          noValidate
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cf-entity" className="text-table font-semibold">
              Applies to
            </label>
            <select
              id="cf-entity"
              name="entity"
              className={`${controlClass} w-auto`}
              defaultValue="initiative"
            >
              {CUSTOM_FIELD_ENTITIES.map((e) => (
                <option key={e} value={e}>
                  {CUSTOM_FIELD_ENTITY_LABELS[e]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cf-label" className="text-table font-semibold">
              Field name
            </label>
            <input
              id="cf-label"
              name="label"
              className={`${fieldClass} w-56`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cf-type" className="text-table font-semibold">
              Type
            </label>
            <select
              id="cf-type"
              value={type}
              onChange={(e) => setType(e.target.value as CustomFieldType)}
              className={`${controlClass} w-auto`}
            >
              {CUSTOM_FIELD_TYPES.map((t) => (
                <option key={t} value={t}>
                  {CUSTOM_FIELD_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          {SELECT_TYPES.includes(type) && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cf-options" className="text-table font-semibold">
                Options (comma separated)
              </label>
              <input
                id="cf-options"
                name="options"
                className={`${fieldClass} w-64`}
              />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cf-help" className="text-table font-semibold">
              Help text (optional)
            </label>
            <input
              id="cf-help"
              name="helpText"
              className={`${fieldClass} w-64`}
            />
          </div>
          <label className="flex items-center gap-2 pb-2 text-body">
            <input type="checkbox" name="required" /> Required
          </label>
          <button type="submit" disabled={pending} className={buttonClass}>
            Add field
          </button>
        </form>
      </section>

      {CUSTOM_FIELD_ENTITIES.map((entity: CustomFieldEntity) => {
        const entityDefs = defs.filter((d) => d.entity === entity);
        return (
          <section
            key={entity}
            aria-labelledby={`cf-${entity}`}
            className="rounded-panel border border-line bg-surface p-4 sm:p-5"
          >
            <h2
              id={`cf-${entity}`}
              className="font-display text-section font-semibold"
            >
              {CUSTOM_FIELD_ENTITY_LABELS[entity]}
            </h2>
            {entityDefs.length === 0 ? (
              <p className="mt-2 text-table text-ink-muted">
                No custom fields yet.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {entityDefs.map((def, index) => (
                  <li
                    key={def.id}
                    data-testid="custom-field-row"
                    className="flex flex-wrap items-center gap-2 py-2.5"
                  >
                    {editing === def.id ? (
                      <form
                        className="flex items-center gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const label = String(
                            new FormData(e.currentTarget).get("label"),
                          );
                          run(
                            updateCustomField({ id: def.id, label }),
                            `Renamed to ${label.trim()}.`,
                            () => setEditing(null),
                          );
                        }}
                      >
                        <input
                          name="label"
                          aria-label={`New name for ${def.label}`}
                          defaultValue={def.label}
                          className={`${controlClass} w-auto`}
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
                          {def.label}
                          {def.isArchived && (
                            <span className="ml-2 text-table font-normal text-ink-muted">
                              (archived)
                            </span>
                          )}
                        </span>
                        <span className="text-table text-ink-muted">
                          {CUSTOM_FIELD_TYPE_LABELS[def.fieldType]}
                          {def.required ? ", required" : ""}
                        </span>
                        <button
                          type="button"
                          disabled={pending || index === 0}
                          className={secondaryButtonClass}
                          aria-label={`Move ${def.label} up`}
                          onClick={() => move(entityDefs, index, -1)}
                        >
                          Up
                        </button>
                        <button
                          type="button"
                          disabled={pending || index === entityDefs.length - 1}
                          className={secondaryButtonClass}
                          aria-label={`Move ${def.label} down`}
                          onClick={() => move(entityDefs, index, 1)}
                        >
                          Down
                        </button>
                        <button
                          type="button"
                          className={secondaryButtonClass}
                          aria-label={`Rename ${def.label}`}
                          onClick={() => setEditing(def.id)}
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          className={secondaryButtonClass}
                          aria-label={`${def.isArchived ? "Restore" : "Archive"} ${def.label}`}
                          onClick={() =>
                            run(
                              setCustomFieldArchived({
                                id: def.id,
                                archived: !def.isArchived,
                              }),
                              `${def.label} ${def.isArchived ? "restored" : "archived"}.`,
                            )
                          }
                        >
                          {def.isArchived ? "Restore" : "Archive"}
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          className={secondaryButtonClass}
                          aria-label={`Delete ${def.label}`}
                          onClick={() =>
                            run(
                              deleteCustomField({ id: def.id }),
                              `${def.label} deleted.`,
                            )
                          }
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
