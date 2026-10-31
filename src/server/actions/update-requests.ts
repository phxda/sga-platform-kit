"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import { toActionError } from "@/lib/db-errors";
import { requestUpdateSchema } from "@/lib/schemas/update-requests";
import { createClient } from "@/lib/supabase/server";

// "Request update" (task 5.3). RLS decides who may ask (private.can_request_update: Leadership,
// or a Committee Lead for an initiative in their committee). The database then notifies the
// initiative's owners (5.1). A pending request is resolved by the next progress update.

export async function requestUpdate(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = requestUpdateSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("update_requests")
    .insert({
      initiative_id: parsed.data.initiativeId,
      message: parsed.data.message,
      // `requested_by` defaults to the signed-in member.
    })
    .select("id")
    .single();
  if (error) {
    // One pending request per person per initiative (the unique index): say so plainly.
    if (error.code === "23505")
      return fail(
        "conflict",
        "You've already asked for an update on this initiative.",
      );
    return { ok: false, error: toActionError(error) };
  }
  revalidatePath("/", "layout");
  return ok(data);
}
