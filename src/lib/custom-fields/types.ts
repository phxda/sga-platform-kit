// Custom field definitions (ARCHITECTURE.md 3.1, 3.3). Definitions are rows in
// custom_field_defs; values live in each record's custom_fields jsonb, keyed by `key`.
// Everything that shows or edits a custom field starts from a CustomFieldDef.

import type { Database } from "@/lib/database.types";

export type CustomFieldEntity =
  Database["public"]["Enums"]["custom_field_entity"];
export type CustomFieldType = Database["public"]["Enums"]["custom_field_type"];

export const CUSTOM_FIELD_ENTITIES = [
  "initiative",
  "communication",
  "contact",
  "department",
] as const satisfies readonly CustomFieldEntity[];

export const CUSTOM_FIELD_TYPES = [
  "short_text",
  "long_text",
  "number",
  "date",
  "single_select",
  "multi_select",
  "member",
  "checkbox",
  "url",
] as const satisfies readonly CustomFieldType[];

export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  short_text: "Short text",
  long_text: "Long text",
  number: "Number",
  date: "Date",
  single_select: "Single select",
  multi_select: "Multi-select",
  member: "Member",
  checkbox: "Checkbox",
  url: "URL",
};

export const CUSTOM_FIELD_ENTITY_LABELS: Record<CustomFieldEntity, string> = {
  initiative: "Initiatives",
  communication: "Communications",
  contact: "Contacts",
  department: "Departments",
};

/** Limits shared with private.custom_field_value_error and the definition checks. */
export const CUSTOM_FIELD_LIMITS = {
  keyPattern: /^[a-z][a-z0-9_]{0,39}$/,
  optionValuePattern: /^[a-z0-9][a-z0-9_-]{0,59}$/,
  labelMax: 80,
  optionLabelMax: 80,
  optionsMax: 100,
  shortTextMax: 500,
  longTextMax: 20000,
  urlMax: 2000,
  numberAbsMax: 1e15,
} as const;

export const SELECT_TYPES: readonly CustomFieldType[] = [
  "single_select",
  "multi_select",
];

export type CustomFieldOption = { value: string; label: string };

export type CustomFieldDef = {
  id: string;
  entity: CustomFieldEntity;
  key: string;
  label: string;
  fieldType: CustomFieldType;
  options: CustomFieldOption[];
  required: boolean;
  helpText: string | null;
  sortOrder: number;
  isArchived: boolean;
};

/** A stored value, as it sits in custom_fields. */
export type CustomFieldValue = string | number | boolean | string[];
export type CustomFieldValues = Record<string, unknown>;

type DefRow = Pick<
  Database["public"]["Tables"]["custom_field_defs"]["Row"],
  | "id"
  | "entity"
  | "key"
  | "label"
  | "field_type"
  | "options"
  | "required"
  | "help_text"
  | "sort_order"
  | "is_archived"
>;

/** The columns to select from custom_field_defs for toCustomFieldDef. */
export const CUSTOM_FIELD_DEF_COLUMNS =
  "id, entity, key, label, field_type, options, required, help_text, sort_order, is_archived";

function parseOptions(raw: unknown): CustomFieldOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((option) =>
    option &&
    typeof option === "object" &&
    typeof (option as CustomFieldOption).value === "string" &&
    typeof (option as CustomFieldOption).label === "string"
      ? [
          {
            value: (option as CustomFieldOption).value,
            label: (option as CustomFieldOption).label,
          },
        ]
      : [],
  );
}

export function toCustomFieldDef(row: DefRow): CustomFieldDef {
  return {
    id: row.id,
    entity: row.entity,
    key: row.key,
    label: row.label,
    fieldType: row.field_type,
    options: parseOptions(row.options),
    required: row.required,
    helpText: row.help_text,
    sortOrder: row.sort_order,
    isArchived: row.is_archived,
  };
}

/** Definitions in display order: sort order, then label. */
export function sortDefs(defs: CustomFieldDef[]): CustomFieldDef[] {
  return [...defs].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label),
  );
}

/** The definitions a form edits and a list offers: not archived, in order. */
export function activeDefs(defs: CustomFieldDef[]): CustomFieldDef[] {
  return sortDefs(defs.filter((def) => !def.isArchived));
}

/** Column and filter id for a custom field, e.g. "cf.budget_code". */
export function customFieldId(key: string): string {
  return `cf.${key}`;
}

export function isCustomFieldId(id: string): boolean {
  return id.startsWith("cf.");
}

export function customFieldKeyOf(id: string): string | null {
  return isCustomFieldId(id) ? id.slice(3) : null;
}

/** Normalises a record's custom_fields column to an object. */
export function valuesOf(raw: unknown): CustomFieldValues {
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as CustomFieldValues)
    : {};
}

/** Null, blank text and empty lists all mean "not set", as in the database. */
export function isEmptyValue(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
  );
}
