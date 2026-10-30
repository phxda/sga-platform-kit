"use client";

import { PersonChip } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { CheckboxGroup } from "@/components/ui/checkbox-group";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { TextArea, TextField } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import type { MemberChoice } from "@/lib/custom-fields/engine";
import {
  activeDefs,
  CUSTOM_FIELD_LIMITS,
  type CustomFieldDef,
} from "@/lib/custom-fields/types";
import type { CustomFieldFormValue } from "@/lib/schemas/custom-fields";

// Radix Select can't hold an empty value, so "Not set" uses a sentinel.
const NOT_SET = "__not_set__";

/** The input for one custom field, chosen by its type. */
export function CustomFieldInput({
  def,
  value,
  onValueChange,
  error,
  members = [],
}: {
  def: CustomFieldDef;
  value: CustomFieldFormValue | undefined;
  onValueChange: (value: CustomFieldFormValue) => void;
  error?: string;
  /** Members for member-type fields (getMemberDirectory); only active ones are offered. */
  members?: readonly MemberChoice[];
}) {
  const common = {
    label: def.label,
    required: def.required,
    hint: def.helpText ?? undefined,
    error,
  };
  const text = typeof value === "string" ? value : "";

  switch (def.fieldType) {
    case "short_text":
      return (
        <TextField
          {...common}
          value={text}
          maxLength={CUSTOM_FIELD_LIMITS.shortTextMax}
          onChange={(e) => onValueChange(e.target.value)}
        />
      );
    case "long_text":
      return (
        <TextArea
          {...common}
          rows={3}
          value={text}
          maxLength={CUSTOM_FIELD_LIMITS.longTextMax}
          onChange={(e) => onValueChange(e.target.value)}
        />
      );
    case "url":
      return (
        <TextField
          {...common}
          type="url"
          inputMode="url"
          placeholder="https://"
          value={text}
          maxLength={CUSTOM_FIELD_LIMITS.urlMax}
          onChange={(e) => onValueChange(e.target.value)}
        />
      );
    case "number":
      return (
        <TextField
          {...common}
          inputMode="decimal"
          value={text}
          className="tabular-nums"
          onChange={(e) => onValueChange(e.target.value)}
        />
      );
    case "date":
      return (
        <DatePicker
          {...common}
          value={text || null}
          onValueChange={(next) => onValueChange(next ?? "")}
        />
      );
    case "single_select": {
      const options = def.options.map((o) => ({
        value: o.value,
        label: o.label,
      }));
      // A value whose option was removed still shows, so saving doesn't silently drop it.
      if (text && !options.some((o) => o.value === text)) {
        options.push({ value: text, label: `${text} (removed option)` });
      }
      if (!def.required) options.unshift({ value: NOT_SET, label: "Not set" });
      return (
        <Select
          {...common}
          options={options}
          value={text || undefined}
          placeholder="Choose"
          onValueChange={(next) => onValueChange(next === NOT_SET ? "" : next)}
        />
      );
    }
    case "multi_select":
      return (
        <CheckboxGroup
          {...common}
          options={def.options}
          columns={def.options.length > 6 ? 2 : 1}
          value={Array.isArray(value) ? value : []}
          onValueChange={onValueChange}
        />
      );
    case "member": {
      const offered = members.filter((m) => m.active || m.id === text);
      return (
        <Combobox
          {...common}
          placeholder="Search members"
          options={offered.map((m) => ({
            value: m.id,
            label: m.name,
            render: (
              <PersonChip
                name={m.name}
                note={m.active ? undefined : "Former member"}
              />
            ),
          }))}
          value={text || null}
          onValueChange={(next) => onValueChange(next ?? "")}
        />
      );
    }
    case "checkbox":
      return (
        <div className="flex flex-col gap-1">
          <Checkbox
            label={
              def.required ? (
                <>
                  {def.label}
                  <span className="text-ink-muted"> (required)</span>
                </>
              ) : (
                def.label
              )
            }
            hint={def.helpText ?? undefined}
            checked={value === true}
            onCheckedChange={onValueChange}
          />
          {error && (
            <p role="alert" className="text-caption text-ink-danger">
              {error}
            </p>
          )}
        </div>
      );
  }
}

/** The slice of a RecordForm (FormApi) that custom fields use. */
export type CustomFieldsFormApi = {
  values: { customFields?: Record<string, unknown> };
  setValue: (name: "customFields", value: unknown) => void;
  error: (name: string) => string | undefined;
};

/**
 * Every active custom field of an entity, in order, inside a RecordForm. The form keeps
 * them under `customFields` (start from toFormValues(defs, record.custom_fields)) and
 * validates them with customFieldsSchema(defs). Renders nothing when there are none.
 */
export function CustomFieldInputs({
  defs,
  form,
  members,
}: {
  defs: CustomFieldDef[];
  form: CustomFieldsFormApi;
  members?: readonly MemberChoice[];
}) {
  const fields = activeDefs(defs);
  if (fields.length === 0) return null;
  const values = form.values.customFields ?? {};
  return (
    <div className="flex flex-col gap-4" data-custom-fields="">
      {fields.map((def) => (
        <CustomFieldInput
          key={def.id}
          def={def}
          value={values[def.key] as CustomFieldFormValue | undefined}
          members={members}
          error={form.error(`customFields.${def.key}`)}
          onValueChange={(next) =>
            form.setValue("customFields", { ...values, [def.key]: next })
          }
        />
      ))}
    </div>
  );
}
