"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import { keyForLabel, optionValueForLabel } from "@/lib/custom-fields/engine";
import {
  CUSTOM_FIELD_DEF_COLUMNS,
  toCustomFieldDef,
  type CustomFieldEntity,
  type CustomFieldOption,
} from "@/lib/custom-fields/types";
import type { Json } from "@/lib/database.types";
import { toActionError } from "@/lib/db-errors";
import {
  customFieldDefCreateSchema,
  customFieldDefUpdateSchema,
  parseCustomFieldValue,
  setCustomFieldValuesSchema,
  type CustomFieldOptionInput,
} from "@/lib/schemas/custom-fields";
import { createClient } from "@/lib/supabase/server";

// Definitions show on every page that has the entity (forms, pages, tables, filters,
// reports), so a change revalidates the whole app.
function revalidateEverywhere() {
  revalidatePath("/", "layout");
}

const ENTITY_PATHS: Record<CustomFieldEntity, string> = {
  initiative: "/initiatives",
  communication: "/communications",
  contact: "/contacts",
  department: "/contacts",
};

/** Gives new options a value derived from their label; existing options keep theirs. */
function withValues(
  options: CustomFieldOptionInput[],
  existing: CustomFieldOption[] = [],
): CustomFieldOption[] {
  const taken = new Set(
    options.flatMap((option) => (option.value ? [option.value] : [])),
  );
  return options.map((option) => {
    if (option.value) return { value: option.value, label: option.label };
    const kept = existing.find(
      (e) => e.label.toLowerCase() === option.label.toLowerCase(),
    );
    const value =
      kept && !taken.has(kept.value)
        ? kept.value
        : optionValueForLabel(option.label, taken);
    taken.add(value);
    return { value, label: option.label };
  });
}

/** Adds a custom field (Leadership, by RLS). It appears everywhere on the next request. */
export async function createCustomField(
  input: unknown,
): Promise<ActionResult<{ id: string; key: string }>> {
  const parsed = customFieldDefCreateSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const value = parsed.data;

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("custom_field_defs")
    .select("key, sort_order")
    .eq("entity", value.entity);
  if (readError) return { ok: false, error: toActionError(readError) };

  const key =
    value.key ??
    keyForLabel(
      value.label,
      (existing ?? []).map((d) => d.key),
    );
  const sortOrder =
    Math.max(-1, ...(existing ?? []).map((d) => d.sort_order)) + 1;

  const { data, error } = await supabase
    .from("custom_field_defs")
    .insert({
      entity: value.entity,
      key,
      label: value.label,
      field_type: value.fieldType,
      options: withValues(value.options),
      required: value.required,
      help_text: value.helpText,
      sort_order: sortOrder,
    })
    .select("id, key")
    .single();
  if (error) {
    if (error.code === "23505") {
      return fail("conflict", "There's already a field with that key.", {
        key: ["There's already a field with that key."],
      });
    }
    return { ok: false, error: toActionError(error) };
  }
  revalidateEverywhere();
  return ok(data);
}

/** Renames a field, edits its options, help text or required flag. */
export async function updateCustomField(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = customFieldDefUpdateSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { id, label, options, required, helpText } = parsed.data;

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("custom_field_defs")
    .select(CUSTOM_FIELD_DEF_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (!current) return fail("not_found", "That field wasn't found.");
  const def = toCustomFieldDef(current);

  const patch: {
    label?: string;
    options?: CustomFieldOption[];
    required?: boolean;
    help_text?: string | null;
  } = {};
  if (label !== undefined) patch.label = label;
  if (required !== undefined) patch.required = required;
  if (helpText !== undefined) patch.help_text = helpText;
  if (options !== undefined) {
    const isSelect =
      def.fieldType === "single_select" || def.fieldType === "multi_select";
    if (!isSelect && options.length > 0) {
      return fail("invalid", "Only select fields have options.", {
        options: ["Only select fields have options."],
      });
    }
    if (isSelect && options.length === 0) {
      return fail("invalid", "Add at least one option.", {
        options: ["Add at least one option."],
      });
    }
    patch.options = withValues(options, def.options);
  }
  if (Object.keys(patch).length === 0) return ok({ id });

  const { data, error } = await supabase
    .from("custom_field_defs")
    .update(patch)
    .eq("id", id)
    .select("id");
  if (error) return { ok: false, error: toActionError(error) };
  if (!data?.length) return fail("not_found", "That field wasn't found.");
  revalidateEverywhere();
  return ok({ id });
}

const archiveSchema = z.object({ id: z.guid(), archived: z.boolean() });

/** Archives a field (hidden from forms, columns and filters; stored values are kept) or restores it. */
export async function setCustomFieldArchived(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = archiveSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("custom_field_defs")
    .update({ is_archived: parsed.data.archived })
    .eq("id", parsed.data.id)
    .select("id");
  if (error) return { ok: false, error: toActionError(error) };
  if (!data?.length) return fail("not_found", "That field wasn't found.");
  revalidateEverywhere();
  return ok({ id: parsed.data.id });
}

const idSchema = z.object({ id: z.guid() });

/** Deletes a field no record has a value for; otherwise says to archive it. */
export async function deleteCustomField(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("custom_field_defs")
    .delete()
    .eq("id", parsed.data.id)
    .select("id");
  if (error) {
    const mapped = toActionError(error);
    return {
      ok: false,
      error: error.code === "23503" ? { ...mapped, code: "conflict" } : mapped,
    };
  }
  if (!data?.length) return fail("not_found", "That field wasn't found.");
  revalidateEverywhere();
  return ok({ id: parsed.data.id });
}

const reorderSchema = z.object({ ids: z.array(z.guid()).min(1).max(500) });

/** Puts an entity's fields in the given order (one statement). */
export async function reorderCustomFields(
  input: unknown,
): Promise<ActionResult<{ moved: number }>> {
  const parsed = reorderSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reorder_config_list", {
    p_list: "custom_field_defs",
    p_ids: parsed.data.ids,
  });
  if (error) return { ok: false, error: toActionError(error) };
  revalidateEverywhere();
  return ok({ moved: data ?? 0 });
}

/**
 * Sets some custom field values on one record (edit in place). Keys left out are kept;
 * empty values clear. Who may edit the record is decided by RLS.
 */
export async function setCustomFieldValues(
  input: unknown,
): Promise<ActionResult<{ values: Record<string, unknown> }>> {
  const parsed = setCustomFieldValuesSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { entity, recordId, values } = parsed.data;

  const supabase = await createClient();
  const { data: rows, error: defsError } = await supabase
    .from("custom_field_defs")
    .select(CUSTOM_FIELD_DEF_COLUMNS)
    .eq("entity", entity)
    .in("key", Object.keys(values));
  if (defsError) return { ok: false, error: toActionError(defsError) };
  const defs = new Map(
    (rows ?? []).map((row) => [row.key, toCustomFieldDef(row)]),
  );

  const payload: Record<string, Json> = {};
  const fieldErrors: Record<string, string[]> = {};
  for (const [key, raw] of Object.entries(values)) {
    const def = defs.get(key);
    if (!def || def.isArchived) {
      fieldErrors[`customFields.${key}`] = [
        def
          ? `${def.label} is archived, so its value can't be changed.`
          : "That field no longer exists.",
      ];
      continue;
    }
    const result = parseCustomFieldValue(def, raw);
    if (result.ok) payload[key] = result.value as Json;
    else fieldErrors[`customFields.${key}`] = [result.message];
  }
  const firstError = Object.values(fieldErrors)[0]?.[0];
  if (firstError) return fail("invalid", firstError, fieldErrors);

  const { data, error } = await supabase.rpc("set_custom_field_values", {
    p_entity: entity,
    p_record_id: recordId,
    p_values: payload,
  });
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath(ENTITY_PATHS[entity], "layout");
  return ok({ values: (data ?? {}) as Record<string, unknown> });
}
