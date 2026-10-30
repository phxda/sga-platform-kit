// The one place that knows what each custom field type means: how a value reads, sorts
// and filters. Forms, detail pages, table columns, filters, exports and the report
// builder all go through these functions, so a field added in Settings behaves the same
// everywhere with no code change.

import { formatDate } from "@/lib/dates";
import {
  customFieldId,
  isEmptyValue,
  type CustomFieldDef,
  type CustomFieldEntity,
  type CustomFieldOption,
  type CustomFieldType,
} from "./types";

/** Display names for member-type values, by member id. */
export type MemberNames = ReadonlyMap<string, string>;

export const NO_MEMBERS: MemberNames = new Map();

/** A member as pickers and member-type fields need them (getMemberDirectory). */
export type MemberChoice = { id: string; name: string; active: boolean };

export function memberNames(members: readonly MemberChoice[]): MemberNames {
  return new Map(members.map((m) => [m.id, m.name]));
}

const numberFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 6,
});

function optionLabel(def: CustomFieldDef, value: string): string {
  return def.options.find((option) => option.value === value)?.label ?? value;
}

/**
 * The value as people read it, or null when it isn't set. Checkboxes read "Yes" or "No"
 * (unset is "No", as filters treat it). Options and members show their current label.
 */
export function formatCustomFieldValue(
  def: CustomFieldDef,
  value: unknown,
  members: MemberNames = NO_MEMBERS,
): string | null {
  if (def.fieldType === "checkbox") return value === true ? "Yes" : "No";
  if (isEmptyValue(value)) return null;
  switch (def.fieldType) {
    case "number":
      return typeof value === "number"
        ? numberFormat.format(value)
        : String(value);
    case "date":
      return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? formatDate(value)
        : String(value);
    case "single_select":
      return optionLabel(def, String(value));
    case "multi_select":
      return (Array.isArray(value) ? value : [value])
        .map((item) => optionLabel(def, String(item)))
        .join(", ");
    case "member":
      return members.get(String(value)) ?? "Unknown member";
    default:
      return String(value);
  }
}

/** A value tables can sort by: numbers and ISO dates sort naturally; empty sorts last. */
export function customFieldSortValue(
  def: CustomFieldDef,
  value: unknown,
  members: MemberNames = NO_MEMBERS,
): string | number | null {
  if (def.fieldType === "checkbox") return value === true ? 1 : 0;
  if (isEmptyValue(value)) return null;
  if (def.fieldType === "number" && typeof value === "number") return value;
  if (def.fieldType === "date") return String(value);
  if (def.fieldType === "single_select") {
    // Option order, as the admin arranged them.
    const index = def.options.findIndex((o) => o.value === value);
    return index === -1 ? def.options.length : index;
  }
  return (formatCustomFieldValue(def, value, members) ?? "").toLowerCase();
}

/** How a field is filtered (ARCHITECTURE.md 7, public.custom_fields_match). */
export type CustomFieldFilterKind = "any" | "contains" | "range" | "is";

export const FILTER_KIND: Record<CustomFieldType, CustomFieldFilterKind> = {
  short_text: "contains",
  long_text: "contains",
  url: "contains",
  number: "range",
  date: "range",
  single_select: "any",
  multi_select: "any",
  member: "any",
  checkbox: "is",
};

/** What kind of data a field holds, for the report builder and exports. */
export type CustomFieldValueKind =
  "text" | "number" | "date" | "option" | "options" | "member" | "boolean";

const VALUE_KIND: Record<CustomFieldType, CustomFieldValueKind> = {
  short_text: "text",
  long_text: "text",
  url: "text",
  number: "number",
  date: "date",
  single_select: "option",
  multi_select: "options",
  member: "member",
  checkbox: "boolean",
};

/**
 * A field as every consumer sees it: the table column id, the filter, the report
 * builder's whitelist entry. Built from the definition, never from code.
 */
export type CustomFieldDescriptor = {
  /** Column, filter and report id: "cf.<key>". */
  id: string;
  key: string;
  entity: CustomFieldEntity;
  label: string;
  fieldType: CustomFieldType;
  valueKind: CustomFieldValueKind;
  filterKind: CustomFieldFilterKind;
  options: CustomFieldOption[];
  archived: boolean;
  def: CustomFieldDef;
};

export function describeCustomField(
  def: CustomFieldDef,
): CustomFieldDescriptor {
  return {
    id: customFieldId(def.key),
    key: def.key,
    entity: def.entity,
    label: def.label,
    fieldType: def.fieldType,
    valueKind: VALUE_KIND[def.fieldType],
    filterKind: FILTER_KIND[def.fieldType],
    options: def.options,
    archived: def.isArchived,
    def,
  };
}

/** Lowercase slug for a key or option value: "Budget code (FY27)" -> "budget_code_fy27". */
export function slugify(label: string, max = 40): string {
  const slug = label
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, max)
    .replace(/_+$/g, "");
  return slug;
}

/** A key for a new field that matches ^[a-z][a-z0-9_]{0,39}$ and isn't taken. */
export function keyForLabel(label: string, taken: Iterable<string>): string {
  let base = slugify(label, 36) || "field";
  if (!/^[a-z]/.test(base)) base = `f_${base}`.slice(0, 36);
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}_${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

/** An option value for a label that isn't taken: ^[a-z0-9][a-z0-9_-]{0,59}$. */
export function optionValueForLabel(
  label: string,
  taken: Iterable<string>,
): string {
  const base = slugify(label, 55) || "option";
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}_${n}`;
    if (!used.has(candidate)) return candidate;
  }
}
