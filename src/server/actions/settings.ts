"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import { toActionError } from "@/lib/db-errors";
import {
  assignPositionSchema,
  autofillSchema,
  createPositionSchema,
  endAssignmentSchema,
  financeSettingsSchema,
  LOGO_MAX_BYTES,
  LOGO_TYPES,
  reassignEntrySchema,
  remindersSchema,
  updatePositionSchema,
} from "@/lib/schemas/settings";
import { createClient } from "@/lib/supabase/server";

// Settings writes (Leadership only, enforced by RLS and the helper functions). Each action
// writes under the member's own session; reminders, autofill and branding are read on the
// next request, so no deploy is involved.

const NOT_ALLOWED = "Settings are for Leadership.";

function refresh(...paths: string[]) {
  for (const path of paths) revalidatePath(path);
  revalidatePath("/", "layout");
}

/** Overdue-after days, escalation delay and escalation recipients (D6). */
export async function saveReminderSettings(
  input: unknown,
): Promise<ActionResult<{ saved: true }>> {
  const parsed = remindersSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { overdueUpdateDays, escalationDelayDays, positionIds } = parsed.data;

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("settings")
    .update({
      overdue_update_days: overdueUpdateDays,
      escalation_delay_days: escalationDelayDays,
    })
    .eq("id", true)
    .select("id");
  if (error) return { ok: false, error: toActionError(error) };
  if (!updated?.length) return fail("forbidden", NOT_ALLOWED);

  const { data: current, error: readError } = await supabase
    .from("escalation_recipient_positions")
    .select("position_id");
  if (readError) return { ok: false, error: toActionError(readError) };
  const have = new Set((current ?? []).map((r) => r.position_id));
  const want = new Set(positionIds);
  const add = [...want].filter((id) => !have.has(id));
  const remove = [...have].filter((id) => !want.has(id));

  if (remove.length) {
    const { error: removeError } = await supabase
      .from("escalation_recipient_positions")
      .delete()
      .in("position_id", remove);
    if (removeError) return { ok: false, error: toActionError(removeError) };
  }
  if (add.length) {
    const { error: addError } = await supabase
      .from("escalation_recipient_positions")
      .insert(add.map((position_id) => ({ position_id })));
    if (addError) return { ok: false, error: toActionError(addError) };
  }
  refresh("/settings/reminders");
  return ok({ saved: true });
}

/** Days an open finance request may sit in one status before its contact is reminded. */
export async function saveFinanceSettings(
  input: unknown,
): Promise<ActionResult<{ saved: true }>> {
  const parsed = financeSettingsSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("settings")
    .update({ finance_stall_days: parsed.data.stallDays })
    .eq("id", true)
    .select("id");
  if (error) return { ok: false, error: toActionError(error) };
  if (!data?.length) return fail("forbidden", NOT_ALLOWED);
  refresh("/settings/finance");
  return ok({ saved: true });
}

/** Autofill switch and monthly upload limit (D11). */
export async function saveAutofillSettings(
  input: unknown,
): Promise<ActionResult<{ saved: true }>> {
  const parsed = autofillSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("settings")
    .update({
      autofill_enabled: parsed.data.enabled,
      ...(parsed.data.minutesEnabled === undefined
        ? {}
        : { minutes_enabled: parsed.data.minutesEnabled }),
      autofill_monthly_limit: parsed.data.monthlyLimit,
    })
    .eq("id", true)
    .select("id");
  if (error) return { ok: false, error: toActionError(error) };
  if (!data?.length) return fail("forbidden", NOT_ALLOWED);
  refresh("/settings/autofill");
  return ok({ saved: true });
}

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Uploads the logo; it replaces the "SGA LOGO" placeholder everywhere (D8). */
export async function uploadLogo(
  formData: FormData,
): Promise<ActionResult<{ path: string }>> {
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) {
    return fail("invalid", "Choose an image to upload.", {
      logo: ["Choose an image to upload."],
    });
  }
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) {
    return fail("invalid", "Use a PNG, JPEG or WebP image.", {
      logo: ["Use a PNG, JPEG or WebP image."],
    });
  }
  if (file.size > LOGO_MAX_BYTES) {
    return fail("invalid", "Keep the logo under 2 MB.", {
      logo: ["Keep the logo under 2 MB."],
    });
  }

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("settings")
    .select("logo_path")
    .eq("id", true)
    .maybeSingle();

  const path = `logo-${Date.now()}.${EXTENSIONS[file.type]}`;
  const { error: uploadError } = await supabase.storage
    .from("branding")
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return fail("forbidden", NOT_ALLOWED);

  const { data, error } = await supabase
    .from("settings")
    .update({ logo_path: path })
    .eq("id", true)
    .select("id");
  if (error || !data?.length) {
    await supabase.storage.from("branding").remove([path]);
    return error
      ? { ok: false, error: toActionError(error) }
      : fail("forbidden", NOT_ALLOWED);
  }
  if (before?.logo_path) {
    await supabase.storage.from("branding").remove([before.logo_path]);
  }
  refresh("/settings/branding");
  return ok({ path });
}

/** Goes back to the "SGA LOGO" placeholder. */
export async function removeLogo(): Promise<ActionResult<{ removed: true }>> {
  const supabase = await createClient();
  const { data: before } = await supabase
    .from("settings")
    .select("logo_path")
    .eq("id", true)
    .maybeSingle();
  const { data, error } = await supabase
    .from("settings")
    .update({ logo_path: null })
    .eq("id", true)
    .select("id");
  if (error) return { ok: false, error: toActionError(error) };
  if (!data?.length) return fail("forbidden", NOT_ALLOWED);
  if (before?.logo_path) {
    await supabase.storage.from("branding").remove([before.logo_path]);
  }
  refresh("/settings/branding");
  return ok({ removed: true });
}

/** Adds a position with its tier (D1: positions are data, tiers carry the permissions). */
export async function createPosition(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createPositionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data: last } = await supabase
    .from("positions")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await supabase
    .from("positions")
    .insert({
      name: v.name,
      position_group: v.group,
      tier: v.tier,
      requires_committee: v.requiresCommittee,
      requires_class_year: v.requiresClassYear,
      sort_order: (last?.sort_order ?? 0) + 1,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") {
      return fail("conflict", "There's already a position with that name.", {
        name: ["There's already a position with that name."],
      });
    }
    return { ok: false, error: toActionError(error) };
  }
  refresh("/settings/positions", "/settings/members");
  return ok({ id: data.id });
}

/** Renames a position, moves it to another tier, or archives it. */
export async function updatePosition(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = updatePositionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { id, name, tier, archived } = parsed.data;
  const patch: { name?: string; tier?: typeof tier; is_archived?: boolean } =
    {};
  if (name !== undefined) patch.name = name;
  if (tier !== undefined) patch.tier = tier;
  if (archived !== undefined) patch.is_archived = archived;
  if (Object.keys(patch).length === 0) return ok({ id });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("positions")
    .update(patch)
    .eq("id", id)
    .select("id");
  if (error) {
    if (error.code === "23505") {
      return fail("conflict", "There's already a position with that name.", {
        name: ["There's already a position with that name."],
      });
    }
    return { ok: false, error: toActionError(error) };
  }
  if (!data?.length) return fail("not_found", "That position wasn't found.");
  refresh("/settings/positions", "/settings/members");
  return ok({ id });
}

/** Gives a member a position (committee or class year where the position needs one). */
export async function assignPosition(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = assignPositionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("member_positions")
    .insert({
      member_id: v.memberId,
      position_id: v.positionId,
      committee_id: v.committeeId ?? null,
      class_year: v.classYear ?? null,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") {
      return fail("conflict", "They already hold that position.");
    }
    return { ok: false, error: toActionError(error) };
  }
  refresh("/settings/members");
  return ok({ id: data.id });
}

/** Ends an assignment today; the history stays. */
export async function removeAssignment(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = endAssignmentSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("member_positions")
    .update({ ended_at: new Date().toISOString() })
    .eq("id", parsed.data.assignmentId)
    .is("ended_at", null)
    .select("id");
  if (error) return { ok: false, error: toActionError(error) };
  if (!data?.length) return fail("not_found", "That assignment wasn't found.");
  refresh("/settings/members");
  return ok({ id: parsed.data.assignmentId });
}

/**
 * Moves every record from one list entry to another, then deletes the old entry. A used
 * entry can't be deleted outright; this is the "offer reassignment" path.
 */
export async function reassignAndDeleteEntry(
  input: unknown,
): Promise<ActionResult<{ moved: number }>> {
  const parsed = reassignEntrySchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { list, id, targetId } = parsed.data;
  const supabase = await createClient();

  const { data: moved, error } = await supabase.rpc("reassign_config_entry", {
    p_list: list,
    p_from: id,
    p_to: targetId,
  });
  if (error) return { ok: false, error: toActionError(error) };

  if (list !== "outcomes" && list !== "categories") {
    const { data: row } = await supabase
      .from(list)
      .select("is_default")
      .eq("id", id)
      .maybeSingle();
    if (row?.is_default) {
      // The default moves with the records, so new records never lose their starting value.
      await supabase.rpc("set_config_list_default", {
        p_list: list,
        p_id: targetId,
      });
    }
  }
  const { error: deleteError } = await supabase
    .from(list)
    .delete()
    .eq("id", id);
  if (deleteError) return { ok: false, error: toActionError(deleteError) };
  refresh("/settings/lists");
  return ok({ moved: moved ?? 0 });
}
