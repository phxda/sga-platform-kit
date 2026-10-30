"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import {
  CONFIG_LISTS,
  configListEntrySchema,
  configListKeySchema,
  toConfigListRow,
  type ConfigListKey,
} from "@/lib/config-lists";
import { toActionError } from "@/lib/db-errors";
import { createClient } from "@/lib/supabase/server";

// Every editable list goes through these actions (Leadership only, by RLS). Lists feed
// pickers, badges, kanban columns and reports on every page, so changes revalidate the app.

function revalidateEverywhere() {
  revalidatePath("/", "layout");
}

function conflictFor(list: ConfigListKey): ActionResult<never> {
  const noun = CONFIG_LISTS[list].noun;
  return fail("conflict", `There's already a ${noun} with that name.`, {
    label: [`There's already a ${noun} with that name.`],
  });
}

const withList = z.object({ list: configListKeySchema }).loose();

/** Adds an entry at the end of a list. */
export async function createListEntry(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const head = withList.safeParse(input);
  if (!head.success) return invalidInput(head.error);
  const { list, ...rest } = head.data;
  const parsed = configListEntrySchema(CONFIG_LISTS[list], "create").safeParse(
    rest,
  );
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { data: last } = await supabase
    .from(list)
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = {
    ...toConfigListRow(parsed.data),
    sort_order: (last?.sort_order ?? -1) + 1,
  };
  const { data, error } = await supabase
    .from(list)
    // The row's columns come from the list's own schema; the table name from a whitelist.
    .insert(row as never)
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return conflictFor(list);
    return { ok: false, error: toActionError(error) };
  }
  revalidateEverywhere();
  return ok({ id: (data as { id: string }).id });
}

/** Renames an entry, or changes its kind, description or committee. */
export async function updateListEntry(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const head = withList.extend({ id: z.guid() }).safeParse(input);
  if (!head.success) return invalidInput(head.error);
  const { list, id, ...rest } = head.data;
  const parsed = configListEntrySchema(CONFIG_LISTS[list], "update").safeParse(
    rest,
  );
  if (!parsed.success) return invalidInput(parsed.error);
  const patch = toConfigListRow(parsed.data);
  if (Object.keys(patch).length === 0) return ok({ id });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from(list)
    .update(patch as never)
    .eq("id", id)
    .select("id");
  if (error) {
    if (error.code === "23505") return conflictFor(list);
    return { ok: false, error: toActionError(error) };
  }
  if (!data?.length) return fail("not_found", "That entry wasn't found.");
  revalidateEverywhere();
  return ok({ id });
}

const archiveSchema = z.object({
  list: configListKeySchema,
  id: z.guid(),
  archived: z.boolean(),
});

/** Archives an entry (records keep it; pickers stop offering it) or restores it. */
export async function setListEntryArchived(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = archiveSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { list, id, archived } = parsed.data;
  const supabase = await createClient();

  if (archived && CONFIG_LISTS[list].hasDefault) {
    const { data: current } = await supabase
      .from(list as "initiative_statuses")
      .select("is_default")
      .eq("id", id)
      .maybeSingle();
    if (current?.is_default) {
      return fail(
        "invalid",
        "This is the default. Choose another default before archiving it.",
      );
    }
  }

  const { data, error } = await supabase
    .from(list)
    .update({ is_archived: archived } as never)
    .eq("id", id)
    .select("id");
  if (error) return { ok: false, error: toActionError(error) };
  if (!data?.length) return fail("not_found", "That entry wasn't found.");
  revalidateEverywhere();
  return ok({ id });
}

const idSchema = z.object({ list: configListKeySchema, id: z.guid() });

/** Deletes an entry no record uses; one in use must be archived instead. */
export async function deleteListEntry(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { list, id } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from(list)
    .delete()
    .eq("id", id)
    .select("id");
  if (error) {
    if (error.code === "23503") {
      return fail(
        "conflict",
        `Records use this ${CONFIG_LISTS[list].noun}, so it can't be deleted. Archive it instead.`,
      );
    }
    return { ok: false, error: toActionError(error) };
  }
  if (!data?.length) return fail("not_found", "That entry wasn't found.");
  revalidateEverywhere();
  return ok({ id });
}

const reorderSchema = z.object({
  list: configListKeySchema,
  ids: z.array(z.guid()).min(1).max(500),
});

/** Puts a list in the given order in one statement. */
export async function reorderList(
  input: unknown,
): Promise<ActionResult<{ moved: number }>> {
  const parsed = reorderSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reorder_config_list", {
    p_list: parsed.data.list,
    p_ids: parsed.data.ids,
  });
  if (error) return { ok: false, error: toActionError(error) };
  revalidateEverywhere();
  return ok({ moved: data ?? 0 });
}

/** Makes an entry the list's default (statuses, channels, communication statuses). */
export async function setListDefault(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { list, id } = parsed.data;
  if (!CONFIG_LISTS[list].hasDefault) {
    return fail("invalid", `${CONFIG_LISTS[list].title} have no default.`);
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_config_list_default", {
    p_list: list,
    p_id: id,
  });
  if (error) {
    if (error.code === "23514") {
      return fail("invalid", "A closed status can't be the default.");
    }
    return { ok: false, error: toActionError(error) };
  }
  revalidateEverywhere();
  return ok({ id });
}
