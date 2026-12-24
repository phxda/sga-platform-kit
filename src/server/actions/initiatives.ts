"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import type { Json } from "@/lib/database.types";
import { toActionError } from "@/lib/db-errors";
import { isEmptyValue, valuesOf } from "@/lib/custom-fields/types";
import {
  abandonSchema,
  initiativeSchema,
  type InitiativeInput,
  type StatusOption,
} from "@/lib/schemas/initiative";
import type { StatusKind } from "@/lib/status-kinds";
import { createClient } from "@/lib/supabase/server";
import { getConfigList } from "@/server/queries/config-lists";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";

// Initiatives are written through RPCs because a save changes more than one row (the
// initiative and its owners). Row security, the abandon guard and the outcome rule decide
// who may do what; these actions validate, call, and translate the answer.

type Saved = { id: string; ref: string };

async function statusOptions(): Promise<StatusOption[]> {
  const statuses = await getConfigList("initiative_statuses", true);
  return statuses.map((s) => ({ id: s.id, kind: s.kind as StatusKind }));
}

function clean(values: Record<string, unknown>): Record<string, Json> {
  return Object.fromEntries(
    Object.entries(values).filter(([, v]) => !isEmptyValue(v)),
  ) as Record<string, Json>;
}

const owners = (list: { kind: string; id: string }[]) =>
  list.map(({ kind, id }) => ({ kind, id }));

function ownerPayload(v: InitiativeInput) {
  return {
    lead: { kind: v.lead.kind, id: v.lead.id },
    co_leads: owners(v.coLeads),
    supporters: owners(v.supporters),
  };
}

export async function createInitiative(
  input: unknown,
): Promise<ActionResult<Saved>> {
  const [defs, statuses] = await Promise.all([
    getCustomFieldDefs("initiative"),
    statusOptions(),
  ]);
  const parsed = initiativeSchema({ mode: "create", defs, statuses }).safeParse(
    input,
  );
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("create_initiative", {
      p: {
        title: v.title,
        description: v.description,
        // Left out when blank so the database defaults it to the signed-in member.
        ...(v.originatingMemberId
          ? { originating_member_id: v.originatingMemberId }
          : {}),
        category_id: v.categoryId,
        status_id: v.statusId,
        start_date: v.startDate,
        target_date: v.targetDate,
        notes: v.notes,
        custom_fields: clean(v.customFields),
        ...ownerPayload(v),
      },
    })
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok({ id: data.id, ref: data.ref });
}

export async function updateInitiative(
  id: string,
  input: unknown,
): Promise<ActionResult<Saved>> {
  const supabase = await createClient();
  const { data: current } = await supabase
    .from("initiatives")
    .select("status_id, originating_member_id, custom_fields")
    .eq("id", id)
    .maybeSingle();
  if (!current) return fail("not_found", "That initiative wasn't found.");
  const [defs, statuses] = await Promise.all([
    getCustomFieldDefs("initiative"),
    statusOptions(),
  ]);
  const parsed = initiativeSchema({
    mode: "update",
    defs,
    initial: valuesOf(current.custom_fields),
    statuses,
    currentStatusId: current.status_id,
  }).safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const kind = statuses.find((s) => s.id === v.statusId)?.kind;
  // Merge so archived fields keep their stored values.
  const merged = clean({
    ...valuesOf(current.custom_fields),
    ...Object.fromEntries(
      Object.entries(v.customFields).map(([k, val]) => [k, val ?? null]),
    ),
  });
  const { data, error } = await supabase
    .rpc("update_initiative", {
      p: {
        id,
        title: v.title,
        description: v.description,
        // Only Leadership may change the originator; sending it unchanged is harmless but
        // it is left out so the guard is never asked.
        ...(v.originatingMemberId &&
        v.originatingMemberId !== current.originating_member_id
          ? { originating_member_id: v.originatingMemberId }
          : {}),
        category_id: v.categoryId,
        // An abandoned initiative keeps its status and outcome (reopening is not part of
        // an edit); Completed carries the outcome and explanation it requires.
        ...(kind === "discontinued" ? {} : { status_id: v.statusId }),
        ...(kind === "done"
          ? {
              outcome_id: v.outcomeId,
              outcome_explanation: v.outcomeExplanation,
            }
          : {}),
        start_date: v.startDate,
        target_date: v.targetDate,
        notes: v.notes,
        custom_fields: merged,
        ...ownerPayload(v),
      },
    })
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok({ id: data.id, ref: data.ref });
}

/** "Delete" (D7): marks the initiative Abandoned / Discontinued with an outcome and a reason. */
export async function abandonInitiative(
  input: unknown,
): Promise<ActionResult<Saved>> {
  const parsed = abandonSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("abandon_initiative", {
      p_initiative_id: parsed.data.id,
      p_outcome_id: parsed.data.outcomeId,
      p_reason: parsed.data.reason,
    })
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok({ id: data.id, ref: data.ref });
}

/** How many next actions abandoning would cancel (D13), for the Abandon dialog. */
export async function countOpenNextActions(
  initiativeId: unknown,
): Promise<number> {
  const id = z.guid().safeParse(initiativeId);
  if (!id.success) return 0;
  const supabase = await createClient();
  const { count } = await supabase
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("initiative_id", id.data)
    .eq("status", "open");
  return count ?? 0;
}
