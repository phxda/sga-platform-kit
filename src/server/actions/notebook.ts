"use server";

import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import { toActionError } from "@/lib/db-errors";
import {
  deleteNotebookEntrySchema,
  saveNotebookEntrySchema,
} from "@/lib/schemas/notebook";
import { createClient } from "@/lib/supabase/server";

// Notebook autosave (task 6.3). Row security keeps every entry with its owner: `owner_id` is
// not insertable (it defaults to the signed-in member), only the owner updates or deletes, and
// a personal entry is never readable by anyone else. These actions do not revalidate the page:
// the editor already shows what was typed, and a refresh would fight the cursor.

export type SavedNotebookEntry = { id: string; updatedAt: string };

export async function saveNotebookEntry(
  input: unknown,
): Promise<ActionResult<SavedNotebookEntry>> {
  const parsed = saveNotebookEntrySchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const query =
    v.mode === "create"
      ? supabase
          .from("notebook_entries")
          .insert({ visibility: v.visibility, title: v.title, body: v.body })
      : supabase
          .from("notebook_entries")
          .update({ title: v.title, body: v.body })
          .eq("id", v.id);
  const { data, error } = await query.select("id, updated_at").maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("not_found", "That note is no longer there.");
  return ok({ id: data.id, updatedAt: data.updated_at });
}

export async function deleteNotebookEntry(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = deleteNotebookEntrySchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notebook_entries")
    .delete()
    .eq("id", parsed.data.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("not_found", "That note is no longer there.");
  return ok({ id: data.id });
}
