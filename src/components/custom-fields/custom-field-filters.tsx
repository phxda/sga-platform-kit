"use client";

import { CheckboxGroup } from "@/components/ui/checkbox-group";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { TextField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { cx } from "@/lib/cx";
import { FILTER_KIND, type MemberChoice } from "@/lib/custom-fields/engine";
import type {
  CustomFieldFilter,
  CustomFieldFilters,
} from "@/lib/custom-fields/filters";
import { activeDefs, type CustomFieldDef } from "@/lib/custom-fields/types";

const ANY = "any";

function RangeFilter({
  def,
  filter,
  onChange,
}: {
  def: CustomFieldDef;
  filter: Extract<CustomFieldFilter, { op: "range" }> | undefined;
  onChange: (filter: CustomFieldFilter | null) => void;
}) {
  const min = filter?.min ?? null;
  const max = filter?.max ?? null;
  const set = (
    nextMin: number | string | null,
    nextMax: number | string | null,
  ) =>
    onChange(
      nextMin === null && nextMax === null
        ? null
        : { op: "range", min: nextMin, max: nextMax },
    );

  if (def.fieldType === "date") {
    return (
      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="mb-1.5 text-table font-semibold text-ink">
          {def.label}
        </legend>
        <div className="grid grid-cols-2 gap-2">
          <DatePicker
            label="From"
            value={typeof min === "string" ? min : null}
            onValueChange={(v) => set(v, max)}
          />
          <DatePicker
            label="To"
            value={typeof max === "string" ? max : null}
            onValueChange={(v) => set(min, v)}
          />
        </div>
      </fieldset>
    );
  }
  const toNumber = (text: string) => {
    const n = Number(text.replace(/,/g, ""));
    return text.trim() && Number.isFinite(n) ? n : null;
  };
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-table font-semibold text-ink">
        {def.label}
      </legend>
      <div className="grid grid-cols-2 gap-2">
        <TextField
          label="At least"
          inputMode="decimal"
          className="tabular-nums"
          defaultValue={min === null ? "" : String(min)}
          onChange={(e) => set(toNumber(e.target.value), max)}
        />
        <TextField
          label="At most"
          inputMode="decimal"
          className="tabular-nums"
          defaultValue={max === null ? "" : String(max)}
          onChange={(e) => set(min, toNumber(e.target.value))}
        />
      </div>
    </fieldset>
  );
}

/** The filter control for one custom field, chosen by its type. */
export function CustomFieldFilterControl({
  def,
  filter,
  onChange,
  members = [],
}: {
  def: CustomFieldDef;
  filter: CustomFieldFilter | undefined;
  /** null removes the filter. */
  onChange: (filter: CustomFieldFilter | null) => void;
  members?: readonly MemberChoice[];
}) {
  switch (FILTER_KIND[def.fieldType]) {
    case "any": {
      const values = filter?.op === "any" ? filter.values : [];
      const set = (next: string[]) =>
        onChange(next.length ? { op: "any", values: next } : null);
      if (def.fieldType === "member") {
        return (
          <Combobox
            label={def.label}
            placeholder="Any member"
            options={members.map((m) => ({ value: m.id, label: m.name }))}
            value={values[0] ?? null}
            onValueChange={(id) => set(id ? [id] : [])}
          />
        );
      }
      return (
        <CheckboxGroup
          label={def.label}
          options={def.options}
          value={values}
          onValueChange={set}
          hint={values.length > 1 ? "Matches any of these" : undefined}
        />
      );
    }
    case "contains":
      return (
        <TextField
          label={def.label}
          placeholder="Contains"
          defaultValue={filter?.op === "contains" ? filter.text : ""}
          onChange={(e) => {
            const text = e.target.value;
            onChange(text.trim() ? { op: "contains", text } : null);
          }}
        />
      );
    case "range":
      return (
        <RangeFilter
          def={def}
          filter={filter?.op === "range" ? filter : undefined}
          onChange={onChange}
        />
      );
    case "is":
      return (
        <Select
          label={def.label}
          options={[
            { value: ANY, label: "Any" },
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
          value={filter?.op === "is" ? (filter.value ? "yes" : "no") : ANY}
          onValueChange={(next) =>
            onChange(next === ANY ? null : { op: "is", value: next === "yes" })
          }
        />
      );
  }
}

/**
 * Filter controls for an entity's active custom fields. Part of the shared filter bar
 * (3.8 and every list): the value is kept in the URL as `cf.<key>` params
 * (writeCustomFieldFilters) and applied with matchCustomFieldIds / custom_fields_match.
 */
export function CustomFieldFilterControls({
  defs,
  value,
  onChange,
  members,
  className,
}: {
  defs: CustomFieldDef[];
  value: CustomFieldFilters;
  onChange: (value: CustomFieldFilters) => void;
  members?: readonly MemberChoice[];
  className?: string;
}) {
  const fields = activeDefs(defs);
  if (fields.length === 0) return null;
  return (
    <div
      role="group"
      aria-label="Custom field filters"
      className={cx(
        "grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3",
        className,
      )}
    >
      {fields.map((def) => (
        <CustomFieldFilterControl
          key={def.id}
          def={def}
          filter={value[def.key]}
          members={members}
          onChange={(filter) => {
            const next = { ...value };
            if (filter) next[def.key] = filter;
            else delete next[def.key];
            onChange(next);
          }}
        />
      ))}
    </div>
  );
}
