"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import type { Json } from "@/lib/database.types";
import { toActionError } from "@/lib/db-errors";
import {
  createSavedReportSchema,
  deleteSavedReportSchema,
  updateSavedReportSchema,
} from "@/lib/schemas/report-definition";
import { toPreview, type PreviewResult } from "@/lib/report-preview";
import { createClient } from "@/lib/supabase/server";
import { parseDefinition, runReport } from "@/server/queries/report-builder";

// The custom report builder's actions (task 7.2). The browser sends a definition (names and
// values, never SQL); it is validated here with Zod and again by the database's compiler,
// and runs under the member's own session. Saved reports: Leadership creates them, everyone
// with the Reports tab reads them, only the owner renames, changes or deletes one (row
// security on saved_reports, ARCHITECTURE.md 5.3).

export async function previewReport(
  definition: unknown,
): Promise<ActionResult<PreviewResult>> {
  const outcome = await runReport(definition);
  if (!outcome.ok) return { ok: false, error: outcome.error };
  return ok(toPreview(outcome.result));
}

function revalidate(id?: string) {
  revalidatePath("/reports/builder");
  if (id) revalidatePath(`/reports/builder/${id}`);
}

export async function createSavedReport(
  input: unknown,
): Promise<ActionResult<{ id: string; name: string }>> {
  const parsed = createSavedReportSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const definition = await parseDefinition(parsed.data.definition);
  if (!definition.ok) return { ok: false, error: definition.error };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_reports")
    .insert({
      name: parsed.data.name,
      definition: definition.definition as unknown as NonNullable<Json>,
    })
    .select("id, name")
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidate();
  return ok({ id: data.id, name: data.name });
}

export async function updateSavedReport(
  input: unknown,
): Promise<ActionResult<{ id: string; name: string }>> {
  const parsed = updateSavedReportSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { id, name } = parsed.data;
  const patch: { name?: string; definition?: NonNullable<Json> } = {};
  if (name !== undefined) patch.name = name;
  if (parsed.data.definition !== undefined) {
    const definition = await parseDefinition(parsed.data.definition);
    if (!definition.ok) return { ok: false, error: definition.error };
    patch.definition = definition.definition as unknown as NonNullable<Json>;
  }
  if (!Object.keys(patch).length)
    return fail("invalid", "There is nothing to change.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_reports")
    .update(patch)
    .eq("id", id)
    .select("id, name")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data)
    return fail(
      "not_found",
      "Only the person who saved this report can change it.",
    );
  revalidate(id);
  return ok({ id: data.id, name: data.name });
}

export async function deleteSavedReport(
  input: unknown,
): Promise<ActionResult<{ id: string; name: string; definition: unknown }>> {
  const parsed = deleteSavedReportSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_reports")
    .delete()
    .eq("id", parsed.data.id)
    .select("id, name, definition")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data)
    return fail(
      "not_found",
      "Only the person who saved this report can delete it.",
    );
  revalidate(data.id);
  return ok({ id: data.id, name: data.name, definition: data.definition });
}
