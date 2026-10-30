import "server-only";
import { cache } from "react";
import {
  CONFIG_LISTS,
  configListColumns,
  sortEntries,
  toConfigListEntry,
  type ConfigListEntry,
  type ConfigListKey,
} from "@/lib/config-lists";
import { createClient } from "@/lib/supabase/server";

/**
 * A list's entries in order, read on every request so a change in Settings applies on
 * the next page load. Pickers leave archived entries out; record pages include them so
 * a record whose status was archived still shows its label.
 */
export const getConfigList = cache(
  async (
    list: ConfigListKey,
    includeArchived = false,
  ): Promise<ConfigListEntry[]> => {
    const spec = CONFIG_LISTS[list];
    const supabase = await createClient();
    let query = supabase.from(list).select(configListColumns(spec));
    if (!includeArchived) query = query.eq("is_archived", false);
    const { data, error } = await query.order("sort_order").order("label");
    if (error) throw new Error(`${list}: ${error.message}`);
    return sortEntries(
      ((data ?? []) as unknown as Record<string, unknown>[]).map(
        toConfigListEntry,
      ),
    );
  },
);
