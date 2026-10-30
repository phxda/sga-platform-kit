"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import type { TablesUpdate } from "@/lib/database.types";
import { toActionError } from "@/lib/db-errors";
import {
  blockerSchema,
  blockerUpdateSchema,
  initiativeFieldSchema,
  progressUpdateSchema,
  PROSE_FIELDS,
} from "@/lib/schemas/initiative-page";
import type { StatusOption } from "@/lib/schemas/initiative";
import type { StatusKind } from "@/lib/status-kinds";
import { createClient } from "@/lib/supabase/server";
import { getConfigList } from "@/server/queries/config-lists";

// Writes from the initiative page (task 3.7). Row security decides who may edit (editors of
// the initiative, mirrored by canEditInitiative); the outcome rule (SG001) and the abandon
// guard (SG008) hold on every route, including these. Each action is one statement or one
// RPC, so it is one transaction.

type Saved = { id: string; ref: string };

async function statusOptions(): Promise<StatusOption[]> {
  const statuses = await getConfigList("initiative_statuses", true);
  return statuses.map((s) => ({ id: s.id, kind: s.kind as StatusKind }));
}

async function currentRow(id: unknown) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("initiatives")
    .select("id, status_id, start_date, target_date")
    .eq("id", id)
    .maybeSingle();
  return data;
}

const NOT_FOUND = "That initiative wasn't found.";
const NOT_ALLOWED = "You can't edit this initiative.";

/**
 * "Post update": the update, the new progress summary, an optional status change and an
 * optional next action, saved together by post_progress_update.
 */
export async function postProgressUpdate(
  input: unknown,
): Promise<ActionResult<Saved & { updateId: string; taskId: string | null }>> {
  const current = await currentRow(
    (input as { initiativeId?: unknown } | null)?.initiativeId,
  );
  if (!current) return fail("not_found", NOT_FOUND);
  const parsed = progressUpdateSchema({
    statuses: await statusOptions(),
    currentStatusId: current.status_id,
  }).safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const changes = v.statusId !== current.status_id;
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("post_progress_update", {
      p: {
        initiative_id: v.initiativeId,
        body: v.body,
        ...(changes
          ? {
              status_id: v.statusId,
              ...(v.outcomeId ? { outcome_id: v.outcomeId } : {}),
              ...(v.outcomeExplanation
                ? { outcome_explanation: v.outcomeExplanation }
                : {}),
            }
          : {}),
        ...(v.nextAction
          ? {
              next_action: {
                title: v.nextAction.title,
                owner_id: v.nextAction.ownerId,
                due_date: v.nextAction.dueDate,
              },
            }
          : {}),
      },
    })
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok({
    id: data.id,
    ref: data.ref,
    updateId: data.update_id,
    taskId: data.task_id,
  });
}

/** Edits one field (or one group: status with its outcome, the owners) in place. */
export async function editInitiativeField(
  input: unknown,
): Promise<ActionResult<Saved>> {
  const current = await currentRow((input as { id?: unknown } | null)?.id);
  if (!current) return fail("not_found", NOT_FOUND);
  const parsed = initiativeFieldSchema({
    statuses: await statusOptions(),
    currentStatusId: current.status_id,
  }).safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();

  if (v.field === "owners") {
    // Several rows change, so the update_initiative RPC does it in one transaction.
    const ownerRefs = (list: { kind: string; id: string }[]) =>
      list.map(({ kind, id }) => ({ kind, id }));
    const { data, error } = await supabase
      .rpc("update_initiative", {
        p: {
          id: v.id,
          lead: { kind: v.lead.kind, id: v.lead.id },
          co_leads: ownerRefs(v.coLeads),
          supporters: ownerRefs(v.supporters),
        },
      })
      .single();
    if (error) return { ok: false, error: toActionError(error) };
    revalidatePath("/", "layout");
    return ok({ id: data.id, ref: data.ref });
  }

  let patch: TablesUpdate<"initiatives">;
  switch (v.field) {
    case "title":
      patch = { title: v.value };
      break;
    case "description":
      patch = { description: v.value };
      break;
    case "progressSummary":
    case "notes":
    case "lessonsLearned":
    case "handoffNotes":
      patch = { [PROSE_FIELDS[v.field]]: v.value };
      break;
    case "targetDate":
      if (current.start_date && v.value < current.start_date)
        return fail(
          "invalid",
          "The target date can't be before the start date",
          { value: ["The target date can't be before the start date"] },
        );
      patch = { target_date: v.value };
      break;
    case "startDate":
      if (v.value && v.value > current.target_date)
        return fail(
          "invalid",
          "The start date can't be after the target date",
          { value: ["The start date can't be after the target date"] },
        );
      patch = { start_date: v.value };
      break;
    case "categoryId":
      patch = { category_id: v.value };
      break;
    case "originatingMemberId":
      patch = { originating_member_id: v.value };
      break;
    case "status":
      patch = { status_id: v.statusId };
      // Closing carries the outcome and explanation it requires; reopening keeps them.
      if (v.outcomeId) patch.outcome_id = v.outcomeId;
      if (v.outcomeExplanation)
        patch.outcome_explanation = v.outcomeExplanation;
      break;
    case "outcome":
      patch = {
        outcome_id: v.outcomeId,
        outcome_explanation: v.outcomeExplanation,
      };
      break;
  }

  const { data, error } = await supabase
    .from("initiatives")
    .update(patch)
    .eq("id", v.id)
    .select("id, ref")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", NOT_ALLOWED);
  revalidatePath("/", "layout");
  return ok(data);
}

/** Records a blocker or a request for support on an initiative. */
export async function addBlocker(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = blockerSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("blockers")
    .insert({
      initiative_id: v.initiativeId,
      description: v.description,
      support_needed: v.supportNeeded,
      needs_leadership_attention: v.needsLeadershipAttention,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok(data);
}

/** Edits, flags, resolves or reopens a blocker. Only the keys given change. */
export async function updateBlocker(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = blockerUpdateSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const patch: TablesUpdate<"blockers"> = {};
  if (v.description !== undefined) patch.description = v.description;
  if (v.supportNeeded !== undefined) patch.support_needed = v.supportNeeded;
  if (v.needsLeadershipAttention !== undefined)
    patch.needs_leadership_attention = v.needsLeadershipAttention;
  if (v.resolved !== undefined)
    patch.resolved_at = v.resolved ? new Date().toISOString() : null;
  if (v.resolutionNote !== undefined) patch.resolution_note = v.resolutionNote;
  if (Object.keys(patch).length === 0)
    return fail("invalid", "Nothing to change.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("blockers")
    .update(patch)
    .eq("id", v.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You can't change that blocker.");
  revalidatePath("/", "layout");
  return ok(data);
}
