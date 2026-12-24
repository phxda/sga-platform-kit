"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import { toActionError } from "@/lib/db-errors";
import {
  createTaskSchema,
  setTaskDueDateSchema,
  setTaskStatusSchema,
} from "@/lib/schemas/tasks";
import type { TablesInsert } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

// RLS decides who may create (log_records) and who may change a task.

export async function createTask(
  input: unknown,
): Promise<ActionResult<{ id: string; ref: string }>> {
  const parsed = createTaskSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      title: v.title,
      details: v.details,
      owner_id: v.ownerId,
      due_date: v.dueDate,
      initiative_id: v.initiativeId ?? null,
      communication_id: v.communicationId ?? null,
      contact_id: v.contactId ?? null,
      department_id: v.departmentId ?? null,
      // `ref` is assigned by the database (private.assign_ref) and not insertable.
    } as TablesInsert<"tasks">)
    .select("id, ref")
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok(data);
}

export async function setTaskStatus(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = setTaskStatusSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You can't change that task.");
  revalidatePath("/", "layout");
  return ok({ id: data.id });
}

/** Change when a task is due (My Work edits it in place). RLS decides who may. */
export async function setTaskDueDate(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = setTaskDueDateSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .update({ due_date: parsed.data.dueDate })
    .eq("id", parsed.data.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You can't change that task.");
  revalidatePath("/", "layout");
  return ok({ id: data.id });
}
