"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import { toActionError } from "@/lib/db-errors";
import {
  linkRecordsSchema,
  searchRecordsSchema,
  unlinkRecordsSchema,
} from "@/lib/schemas/links";
import { createClient } from "@/lib/supabase/server";
import { searchLinkable, type LinkCandidate } from "@/server/queries/links";

// Linking is symmetric: the database normalises the ends (`record_links_normalize`), so
// linking from either side stores one row and removing it removes it from both pages.
// RLS is the authority on who may link and unlink.

export async function linkRecords(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = linkRecordsSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { from, to, note } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("record_links")
    .insert({
      a_type: from.type,
      a_id: from.id,
      b_type: to.type,
      b_id: to.id,
      note,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505")
      return fail("conflict", "Those records are already linked.");
    return { ok: false, error: toActionError(error) };
  }
  revalidatePath("/", "layout");
  return ok({ id: data.id });
}

export async function unlinkRecords(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = unlinkRecordsSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("record_links")
    .delete()
    .eq("id", parsed.data.linkId)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You can't remove that link.");
  revalidatePath("/", "layout");
  return ok({ id: data.id });
}

export async function searchRecords(
  input: unknown,
): Promise<ActionResult<LinkCandidate[]>> {
  const parsed = searchRecordsSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  return ok(await searchLinkable(parsed.data.q, parsed.data.types));
}
