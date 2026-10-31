"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import type { TablesInsert } from "@/lib/database.types";
import { toActionError } from "@/lib/db-errors";
import { decisionSchema } from "@/lib/schemas/documents";
import { createClient } from "@/lib/supabase/server";

// Decisions are logged by anyone who logs records and edited by their author or Leadership;
// RLS is the authority. Never deleted.

type Saved = { id: string; ref: string };

export async function createDecision(
  input: unknown,
): Promise<ActionResult<Saved>> {
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("decisions")
    .insert({
      title: v.title,
      decided_on: v.decidedOn,
      decided_by: v.decidedBy,
      description: v.description,
      // `ref` is assigned by the database (private.assign_ref).
    } as TablesInsert<"decisions">)
    .select("id, ref")
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/decisions", "layout");
  return ok(data);
}

export async function updateDecision(
  id: string,
  input: unknown,
): Promise<ActionResult<Saved>> {
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("decisions")
    .update({
      title: v.title,
      decided_on: v.decidedOn,
      decided_by: v.decidedBy,
      description: v.description,
    })
    .eq("id", id)
    .select("id, ref")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You don't have permission to do that.");
  revalidatePath("/decisions", "layout");
  return ok(data);
}
