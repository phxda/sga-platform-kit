// Zod schemas for custom fields (ARCHITECTURE.md 6.2). Record ids use z.guid(), not
// z.uuid(): Postgres accepts any 8-4-4-4-12 hex id, and the demo seed's ids are not
// RFC 4122 variants, which z.uuid() refuses. customFieldsSchema(defs) is built
// from definitions at runtime, so forms and Server Actions validate a field added in
// Settings without a code change. private.custom_field_value_error is the authority; these
// rules mirror it so people see problems before they save.

import { z } from "zod";
import { fromIso, isValidYmd } from "@/lib/date-input";
import {
  activeDefs,
  CUSTOM_FIELD_ENTITIES,
  CUSTOM_FIELD_LIMITS as LIMITS,
  CUSTOM_FIELD_TYPES,
  isEmptyValue,
  SELECT_TYPES,
  type CustomFieldDef,
  type CustomFieldValue,
  type CustomFieldValues,
} from "@/lib/custom-fields/types";

// ---------------------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------------------

/** What a form holds for each type while someone edits it. */
export type CustomFieldFormValue = string | string[] | boolean;

type Parsed =
  { ok: true; value: CustomFieldValue | null } | { ok: false; message: string };

const URL_PATTERN = /^https?:\/\/\S+$/i;

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Turns what a form holds (or what a client sent) into the stored value, or says what is
 * wrong. Empty input becomes null, which clears the value.
 */
export function parseCustomFieldValue(
  def: CustomFieldDef,
  input: unknown,
): Parsed {
  const label = def.label;
  if (def.fieldType === "checkbox") {
    if (input === undefined || input === null || input === "") {
      return def.required
        ? { ok: false, message: `Check ${label} to continue.` }
        : { ok: true, value: null };
    }
    if (typeof input !== "boolean")
      return { ok: false, message: `${label} must be checked or unchecked.` };
    if (def.required && !input)
      return { ok: false, message: `Check ${label} to continue.` };
    return { ok: true, value: input };
  }

  const text = typeof input === "string" ? input.trim() : input;
  if (isEmptyValue(text)) {
    return def.required
      ? { ok: false, message: `${label} is required.` }
      : { ok: true, value: null };
  }

  switch (def.fieldType) {
    case "short_text":
    case "long_text": {
      if (typeof text !== "string")
        return { ok: false, message: `${label} must be text.` };
      const max =
        def.fieldType === "short_text"
          ? LIMITS.shortTextMax
          : LIMITS.longTextMax;
      if (text.length > max)
        return {
          ok: false,
          message: `${label} must be ${max.toLocaleString("en-US")} characters or fewer.`,
        };
      return { ok: true, value: text };
    }
    case "url": {
      if (typeof text !== "string")
        return { ok: false, message: `${label} must be text.` };
      if (text.length > LIMITS.urlMax || !URL_PATTERN.test(text))
        return {
          ok: false,
          message: `${label} must be a web address starting with http:// or https://.`,
        };
      return { ok: true, value: text };
    }
    case "number": {
      const number =
        typeof text === "number"
          ? text
          : typeof text === "string"
            ? Number(text.replace(/,/g, ""))
            : Number.NaN;
      if (!Number.isFinite(number))
        return { ok: false, message: `${label} must be a number.` };
      if (Math.abs(number) >= LIMITS.numberAbsMax)
        return { ok: false, message: `${label} is too large.` };
      return { ok: true, value: number };
    }
    case "date": {
      const ymd = typeof text === "string" ? fromIso(text) : null;
      if (!ymd || !isValidYmd(ymd))
        return { ok: false, message: `${label} must be a date.` };
      return { ok: true, value: text as string };
    }
    case "single_select": {
      if (
        typeof text !== "string" ||
        !def.options.some((option) => option.value === text)
      )
        return {
          ok: false,
          message: `Choose one of the options for ${label}.`,
        };
      return { ok: true, value: text };
    }
    case "multi_select": {
      const list = Array.isArray(text) ? text : null;
      const allowed = new Set(def.options.map((option) => option.value));
      if (
        !list ||
        list.some((item) => typeof item !== "string" || !allowed.has(item)) ||
        new Set(list).size !== list.length
      )
        return { ok: false, message: `Choose from the options for ${label}.` };
      // Keep the admin's option order, so the same choice always stores the same way.
      return {
        ok: true,
        value: def.options
          .map((option) => option.value)
          .filter((value) => list.includes(value)),
      };
    }
    case "member": {
      if (typeof text !== "string" || !z.guid().safeParse(text).success)
        return { ok: false, message: `${label} must be an SGA member.` };
      return { ok: true, value: text };
    }
  }
}

/**
 * Schema for a record's custom_fields, built from the entity's definitions. Output has a
 * key for every active field: the stored value, or null to clear it. Archived and unknown
 * keys are dropped. With `initial`, a value that hasn't changed is accepted as it is, even
 * if its option has since been removed (the database applies the same rule).
 */
export function customFieldsSchema(
  defs: CustomFieldDef[],
  { initial = {} }: { initial?: CustomFieldValues } = {},
) {
  const shape: Record<string, z.ZodType<CustomFieldValue | null>> = {};
  for (const def of activeDefs(defs)) {
    // optional() so an absent key still reaches the transform (Zod 4 skips it otherwise).
    shape[def.key] = z
      .unknown()
      .optional()
      .transform((input, ctx) => {
        const before = initial[def.key];
        if (before !== undefined && sameValue(input, before)) {
          return before as CustomFieldValue;
        }
        const parsed = parseCustomFieldValue(def, input);
        if (!parsed.ok) {
          ctx.addIssue({ code: "custom", message: parsed.message });
          return z.NEVER;
        }
        if (before !== undefined && sameValue(parsed.value, before)) {
          return before as CustomFieldValue;
        }
        return parsed.value;
      });
  }
  return z.object(shape);
}

export type CustomFieldsOutput = Record<string, CustomFieldValue | null>;

/** Stored value -> what the form's input holds. */
export function toFormValue(
  def: CustomFieldDef,
  stored: unknown,
): CustomFieldFormValue {
  switch (def.fieldType) {
    case "checkbox":
      return stored === true;
    case "multi_select":
      return Array.isArray(stored) ? stored.map(String) : [];
    case "number":
      return typeof stored === "number" ? String(stored) : "";
    default:
      return typeof stored === "string" ? stored : "";
  }
}

/** A record's stored values -> the form's starting values for every active field. */
export function toFormValues(
  defs: CustomFieldDef[],
  stored: CustomFieldValues = {},
): Record<string, CustomFieldFormValue> {
  return Object.fromEntries(
    activeDefs(defs).map((def) => [def.key, toFormValue(def, stored[def.key])]),
  );
}

// ---------------------------------------------------------------------------------------
// Definitions (Settings > Lists and fields, task 8.1; Server Actions in 3.1)
// ---------------------------------------------------------------------------------------

const optionInputSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Give each option a name")
    .max(LIMITS.optionLabelMax, "Keep option names under 80 characters"),
  /** Leave out for a new option; the server derives it from the label. */
  value: z
    .string()
    .regex(
      LIMITS.optionValuePattern,
      "Option values are lowercase letters, numbers, - and _",
    )
    .optional(),
});
export type CustomFieldOptionInput = z.infer<typeof optionInputSchema>;

const optionsSchema = z
  .array(optionInputSchema)
  .max(LIMITS.optionsMax, "Keep it to 100 options")
  .default([]);

function checkOptions(
  value: { options: CustomFieldOptionInput[] },
  ctx: z.RefinementCtx,
  isSelect: boolean,
) {
  if (isSelect && value.options.length === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["options"],
      message: "Add at least one option",
    });
  }
  if (!isSelect && value.options.length > 0) {
    ctx.addIssue({
      code: "custom",
      path: ["options"],
      message: "Only select fields have options",
    });
  }
  const labels = value.options.map((o) => o.label.toLowerCase());
  const values = value.options.flatMap((o) => (o.value ? [o.value] : []));
  if (
    new Set(labels).size !== labels.length ||
    new Set(values).size !== values.length
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["options"],
      message: "Each option needs a different name",
    });
  }
}

const labelSchema = z
  .string()
  .trim()
  .min(1, "Name the field")
  .max(LIMITS.labelMax, "Keep the name under 80 characters");
const helpTextSchema = z
  .string()
  .trim()
  .max(500, "Keep help text under 500 characters")
  .optional()
  .transform((value) => value || null);

export const customFieldDefCreateSchema = z
  .object({
    entity: z.enum(CUSTOM_FIELD_ENTITIES),
    label: labelSchema,
    /** Optional; derived from the label when left out. Can't change later. */
    key: z
      .string()
      .regex(
        LIMITS.keyPattern,
        "Keys start with a letter and use lowercase letters, numbers and _",
      )
      .optional(),
    fieldType: z.enum(CUSTOM_FIELD_TYPES),
    options: optionsSchema,
    required: z.boolean().default(false),
    helpText: helpTextSchema,
  })
  .superRefine((value, ctx) =>
    checkOptions(value, ctx, SELECT_TYPES.includes(value.fieldType)),
  );
export type CustomFieldDefCreate = z.infer<typeof customFieldDefCreateSchema>;

/** Entity, key and type never change (SG007); archive and add a new field instead. */
export const customFieldDefUpdateSchema = z.object({
  id: z.guid(),
  label: labelSchema.optional(),
  options: z.array(optionInputSchema).max(LIMITS.optionsMax).optional(),
  required: z.boolean().optional(),
  /** Leave out to keep; empty or null clears it. */
  helpText: z
    .string()
    .trim()
    .max(500, "Keep help text under 500 characters")
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value || null)),
});
export type CustomFieldDefUpdate = z.infer<typeof customFieldDefUpdateSchema>;

export const setCustomFieldValuesSchema = z.object({
  entity: z.enum(CUSTOM_FIELD_ENTITIES),
  recordId: z.guid(),
  values: z.record(z.string(), z.unknown()),
});
