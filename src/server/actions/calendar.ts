"use server";

import { revalidatePath } from "next/cache";
import { ok, type ActionResult } from "@/lib/action-result";
import { toActionError } from "@/lib/db-errors";
import { createClient } from "@/lib/supabase/server";

/**
 * Creates or replaces the signed-in member's private calendar link. The raw token is shown
 * once; the database keeps only its hash, and the previous link stops working at once.
 */
export async function resetCalendarToken(): Promise<
  ActionResult<{ token: string }>
> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reset_calendar_token");
  if (error || !data) {
    return {
      ok: false,
      error: toActionError(error ?? { message: "Could not create the link." }),
    };
  }
  revalidatePath("/calendar");
  return ok({ token: data });
}
