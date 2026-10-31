"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import { toActionError } from "@/lib/db-errors";
import {
  emailPreferenceSchema,
  markReadSchema,
} from "@/lib/schemas/notifications";
import { createClient } from "@/lib/supabase/server";

// RLS limits every call to the signed-in member's own notifications and preferences, and the
// only column a recipient may change on a notification is read_at.

export async function markNotificationRead(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = markReadSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .is("read_at", null);
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok({ id: parsed.data.id });
}

export async function markAllNotificationsRead(): Promise<
  ActionResult<{ count: number }>
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null)
    .select("id");
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok({ count: data?.length ?? 0 });
}

export async function setEmailPreference(
  input: unknown,
): Promise<ActionResult<{ event: string; emailEnabled: boolean }>> {
  const parsed = emailPreferenceSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { event, emailEnabled } = parsed.data;
  const supabase = await createClient();
  // member_id defaults to the signed-in member and RLS pins it there.
  const updated = await supabase
    .from("notification_preferences")
    .update({ email_enabled: emailEnabled })
    .eq("event", event)
    .select("event");
  if (updated.error) return { ok: false, error: toActionError(updated.error) };
  if ((updated.data ?? []).length === 0) {
    const { error } = await supabase
      .from("notification_preferences")
      .insert({ event, email_enabled: emailEnabled } as never);
    if (error) {
      return error.code === "23505"
        ? fail("conflict", "Try that again.")
        : { ok: false, error: toActionError(error) };
    }
  }
  revalidatePath("/account");
  return ok({ event, emailEnabled });
}
