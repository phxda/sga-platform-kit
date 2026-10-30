import "server-only";
import { cache } from "react";
import {
  hasCustomFieldFilters,
  type CustomFieldFilters,
} from "@/lib/custom-fields/filters";
import {
  CUSTOM_FIELD_DEF_COLUMNS,
  sortDefs,
  toCustomFieldDef,
  type CustomFieldDef,
  type CustomFieldEntity,
} from "@/lib/custom-fields/types";
import { createClient } from "@/lib/supabase/server";

/**
 * An entity's custom field definitions, in order, read on every request (never cached
 * across requests), so a field added in Settings shows up on the next page load.
 * Archived fields are included only when asked: detail pages and exports still show
 * their stored values; forms, column pickers and filters use active ones.
 */
export const getCustomFieldDefs = cache(
  async (
    entity: CustomFieldEntity,
    includeArchived = false,
  ): Promise<CustomFieldDef[]> => {
    const supabase = await createClient();
    let query = supabase
      .from("custom_field_defs")
      .select(CUSTOM_FIELD_DEF_COLUMNS)
      .eq("entity", entity);
    if (!includeArchived) query = query.eq("is_archived", false);
    const { data, error } = await query.order("sort_order").order("label");
    if (error) throw new Error(`custom_field_defs: ${error.message}`);
    return sortDefs((data ?? []).map(toCustomFieldDef));
  },
);

/** Every entity's definitions (Settings, the report builder). */
export const getAllCustomFieldDefs = cache(
  async (includeArchived = true): Promise<CustomFieldDef[]> => {
    const supabase = await createClient();
    let query = supabase
      .from("custom_field_defs")
      .select(CUSTOM_FIELD_DEF_COLUMNS);
    if (!includeArchived) query = query.eq("is_archived", false);
    const { data, error } = await query
      .order("entity")
      .order("sort_order")
      .order("label");
    if (error) throw new Error(`custom_field_defs: ${error.message}`);
    return (data ?? []).map(toCustomFieldDef);
  },
);

/**
 * IDs of the entity's records (that the caller can read) matching the custom field
 * filters, or null when there are none to apply. Lists narrow with `.in("id", ids)`;
 * SQL functions call public.custom_fields_match directly.
 */
export async function matchCustomFieldIds(
  entity: CustomFieldEntity,
  filters: CustomFieldFilters,
): Promise<string[] | null> {
  if (!hasCustomFieldFilters(filters)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("match_custom_fields", {
    p_entity: entity,
    p_filter: filters,
  });
  if (error) throw new Error(`match_custom_fields: ${error.message}`);
  return (data ?? []) as string[];
}
