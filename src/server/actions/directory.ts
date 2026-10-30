"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import type { Json, TablesInsert } from "@/lib/database.types";
import { toActionError } from "@/lib/db-errors";
import { isEmptyValue, valuesOf } from "@/lib/custom-fields/types";
import {
  contactSchema,
  departmentSchema,
  endRelationshipOwnerSchema,
  relationshipOwnerSchema,
} from "@/lib/schemas/directory";
import { createClient } from "@/lib/supabase/server";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";

// Writes to the shared directory (ARCHITECTURE.md 5.3): anyone who logs records adds and
// edits; RLS is the authority. Archive, never delete.

type Saved = { id: string; ref: string };

function clean(values: Record<string, unknown>): Record<string, Json> {
  return Object.fromEntries(
    Object.entries(values).filter(([, v]) => !isEmptyValue(v)),
  ) as Record<string, Json>;
}

function conflict(message: string, field: string): ActionResult<never> {
  return fail("conflict", message, { [field]: [message] });
}

export async function createContact(
  input: unknown,
): Promise<ActionResult<Saved>> {
  const defs = await getCustomFieldDefs("contact");
  const parsed = contactSchema(defs).safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contacts")
    .insert({
      full_name: v.fullName,
      title: v.title,
      department_id: v.departmentId,
      email: v.email,
      phone: v.phone,
      office_location: v.officeLocation,
      other_contact_info: v.otherContactInfo,
      subject_areas: v.subjectAreas,
      notes: v.notes,
      custom_fields: clean(v.customFields),
      // `ref` is assigned by the database (private.assign_ref) and not insertable.
    } as TablesInsert<"contacts">)
    .select("id, ref")
    .single();
  if (error) {
    if (error.code === "23505")
      return conflict("A contact with that email already exists.", "email");
    return { ok: false, error: toActionError(error) };
  }
  revalidatePath("/contacts", "layout");
  return ok(data);
}

export async function updateContact(
  id: string,
  input: unknown,
): Promise<ActionResult<Saved>> {
  const supabase = await createClient();
  const { data: current } = await supabase
    .from("contacts")
    .select("custom_fields")
    .eq("id", id)
    .maybeSingle();
  if (!current) return fail("not_found", "That contact wasn't found.");
  const defs = await getCustomFieldDefs("contact");
  const parsed = contactSchema(defs, valuesOf(current.custom_fields)).safeParse(
    input,
  );
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  // Merge so archived fields keep their stored values.
  const merged = clean({
    ...valuesOf(current.custom_fields),
    ...Object.fromEntries(
      Object.entries(v.customFields).map(([k, val]) => [k, val ?? null]),
    ),
  });
  const { data, error } = await supabase
    .from("contacts")
    .update({
      full_name: v.fullName,
      title: v.title,
      department_id: v.departmentId,
      email: v.email,
      phone: v.phone,
      office_location: v.officeLocation,
      other_contact_info: v.otherContactInfo,
      subject_areas: v.subjectAreas,
      notes: v.notes,
      custom_fields: merged,
    })
    .eq("id", id)
    .select("id, ref")
    .maybeSingle();
  if (error) {
    if (error.code === "23505")
      return conflict("A contact with that email already exists.", "email");
    return { ok: false, error: toActionError(error) };
  }
  if (!data) return fail("forbidden", "You don't have permission to do that.");
  revalidatePath("/contacts", "layout");
  return ok(data);
}

export async function createDepartment(
  input: unknown,
): Promise<ActionResult<Saved>> {
  const defs = await getCustomFieldDefs("department");
  const parsed = departmentSchema(defs).safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("departments")
    .insert({
      name: v.name,
      kind: v.kind,
      parent_id: v.parentId,
      description: v.description,
      website: v.website,
      email: v.email,
      phone: v.phone,
      location: v.location,
      subject_areas: v.subjectAreas,
      notes: v.notes,
      custom_fields: clean(v.customFields),
    } as TablesInsert<"departments">)
    .select("id, ref")
    .single();
  if (error) {
    if (error.code === "23505")
      return conflict("There's already a department with that name.", "name");
    return { ok: false, error: toActionError(error) };
  }
  revalidatePath("/contacts", "layout");
  return ok(data);
}

export async function updateDepartment(
  id: string,
  input: unknown,
): Promise<ActionResult<Saved>> {
  const supabase = await createClient();
  const { data: current } = await supabase
    .from("departments")
    .select("custom_fields")
    .eq("id", id)
    .maybeSingle();
  if (!current) return fail("not_found", "That department wasn't found.");
  const defs = await getCustomFieldDefs("department");
  const parsed = departmentSchema(
    defs,
    valuesOf(current.custom_fields),
  ).safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  if (v.parentId === id)
    return fail("invalid", "A department can't be its own parent.", {
      parentId: ["A department can't be its own parent."],
    });
  const merged = clean({
    ...valuesOf(current.custom_fields),
    ...Object.fromEntries(
      Object.entries(v.customFields).map(([k, val]) => [k, val ?? null]),
    ),
  });
  const { data, error } = await supabase
    .from("departments")
    .update({
      name: v.name,
      kind: v.kind,
      parent_id: v.parentId,
      description: v.description,
      website: v.website,
      email: v.email,
      phone: v.phone,
      location: v.location,
      subject_areas: v.subjectAreas,
      notes: v.notes,
      custom_fields: merged,
    })
    .eq("id", id)
    .select("id, ref")
    .maybeSingle();
  if (error) {
    if (error.code === "23505")
      return conflict("There's already a department with that name.", "name");
    return { ok: false, error: toActionError(error) };
  }
  if (!data) return fail("forbidden", "You don't have permission to do that.");
  revalidatePath("/contacts", "layout");
  return ok(data);
}

/** Archives or restores a contact or department (they are never deleted). */
export async function setDirectoryArchived(
  kind: "contact" | "department",
  id: string,
  archived: boolean,
): Promise<ActionResult<{ id: string }>> {
  const supabase = await createClient();
  const table = kind === "contact" ? "contacts" : "departments";
  const { data, error } = await supabase
    .from(table)
    .update({ is_archived: archived })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You don't have permission to do that.");
  revalidatePath("/contacts", "layout");
  return ok({ id: data.id });
}

/** Assigns a relationship owner (liaison) to a contact or department. */
export async function assignRelationshipOwner(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = relationshipOwnerSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("relationship_owners")
    .insert({
      member_id: v.memberId,
      department_id: v.departmentId ?? null,
      contact_id: v.contactId ?? null,
      role_label: v.roleLabel,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505")
      return conflict("That member already holds this role here.", "roleLabel");
    return { ok: false, error: toActionError(error) };
  }
  revalidatePath("/contacts", "layout");
  return ok(data);
}

/** Ends a relationship ownership; the history stays. */
export async function endRelationshipOwner(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = endRelationshipOwnerSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("relationship_owners")
    .update({ ended_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .is("ended_at", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You don't have permission to do that.");
  revalidatePath("/contacts", "layout");
  return ok(data);
}
