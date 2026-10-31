"use server";

import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import { toActionError, type DbError } from "@/lib/db-errors";
import {
  suggestionRequestSchema,
  type RelatedSuggestions,
} from "@/lib/schemas/suggestions";
import { getRelatedSuggestions } from "@/server/queries/suggestions";

/**
 * Initiatives and earlier communications that look related to what is being logged
 * (task 3.13). A read, a Server Action only because the form calls it from the browser.
 */
export async function loadRelatedSuggestions(
  input: unknown,
): Promise<ActionResult<RelatedSuggestions>> {
  const parsed = suggestionRequestSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  try {
    return ok(await getRelatedSuggestions(parsed.data));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error)
      return { ok: false, error: toActionError(error as DbError) };
    return fail("unknown", "Couldn't look for related records.");
  }
}
