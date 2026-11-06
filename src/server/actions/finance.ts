"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import { toActionError } from "@/lib/db-errors";
import type { TablesInsert, TablesUpdate } from "@/lib/database.types";
import {
  addFinanceActionSchema,
  archiveFinanceRequestSchema,
  attachFinanceFileSchema,
  attachFinanceLinkSchema,
  changeFinanceStatusSchema,
  createFinanceRequestSchema,
  detachFinanceDocumentSchema,
  editFinanceRequestSchema,
  linkFinanceRecordSchema,
  unlinkFinanceRecordSchema,
} from "@/lib/schemas/finance";
import { createClient } from "@/lib/supabase/server";
import {
  attachLink,
  attachUploadedFile,
  discardUpload,
  prepareDocumentUpload,
} from "@/server/actions/documents";
import { financeRefusal } from "@/server/finance-access";

// Finance requests (task 11.2). Every action first checks the caller holds `finance_access`
// and refuses otherwise; row security enforces the same rule underneath, so a caller who
// got past the check would still read and write nothing. Amounts are integer cents.

const refresh = () => revalidatePath("/", "layout");

/** The status new requests start in: the Settings default. */
async function defaultStatusId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("finance_statuses")
    .select("id")
    .eq("is_default", true)
    .eq("is_archived", false)
    .maybeSingle();
  return data?.id ?? null;
}

const CONTACT_WITHOUT_ACCESS =
  "That member can't open finance requests. Choose someone with finance access.";

/** Null when the member may be the SGA contact (or none is named), else the refusal. */
async function contactRefusal(
  memberId: string | null | undefined,
): Promise<ActionResult<never> | null> {
  if (!memberId) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("finance_contact_member_ids");
  const ids = (data ?? []) as unknown as string[];
  return ids.includes(memberId)
    ? null
    : fail("invalid", CONTACT_WITHOUT_ACCESS);
}

export async function createFinanceRequest(
  input: unknown,
): Promise<ActionResult<{ id: string; ref: string }>> {
  const refused = await financeRefusal();
  if (refused) return refused;
  const parsed = createFinanceRequestSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const badContact = await contactRefusal(v.sgaContactMemberId);
  if (badContact) return badContact;
  const statusId = v.statusId ?? (await defaultStatusId());
  if (!statusId)
    return fail(
      "invalid",
      "There is no default finance status. Ask an administrator to set one in Settings.",
    );
  const supabase = await createClient();
  const row: Omit<
    TablesInsert<"finance_requests">,
    "ref" | "status_changed_at"
  > = {
    title: v.title,
    description: v.description,
    requested_amount_cents: v.requestedAmount,
    po_invoice_number: v.poInvoiceNumber,
    due_date: v.dueDate,
    rso_name: v.rsoName,
    rso_email: v.rsoEmail,
    status_id: statusId,
  };
  // Left out when blank so the database default (the caller) applies.
  if (v.sgaContactMemberId) row.sga_contact_member_id = v.sgaContactMemberId;
  const { data, error } = await supabase
    .from("finance_requests")
    // `ref` and `status_changed_at` are filled in by triggers.
    .insert(row as TablesInsert<"finance_requests">)
    .select("id, ref")
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  refresh();
  return ok(data);
}

/** Edit fields of a request. Only the fields present in the input change. */
export async function editFinanceRequest(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const refused = await financeRefusal();
  if (refused) return refused;
  const parsed = editFinanceRequestSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const badContact = await contactRefusal(v.sgaContactMemberId);
  if (badContact) return badContact;
  const patch: TablesUpdate<"finance_requests"> = {};
  if (v.title !== undefined) patch.title = v.title;
  if (v.description !== undefined) patch.description = v.description;
  if (v.requestedAmount !== undefined)
    patch.requested_amount_cents = v.requestedAmount;
  if (v.approvedAmount !== undefined)
    patch.approved_amount_cents = v.approvedAmount;
  if (v.poInvoiceNumber !== undefined)
    patch.po_invoice_number = v.poInvoiceNumber;
  if (v.dueDate !== undefined) patch.due_date = v.dueDate;
  if (v.sgaContactMemberId !== undefined)
    patch.sga_contact_member_id = v.sgaContactMemberId;
  if (v.rsoName !== undefined) patch.rso_name = v.rsoName;
  if (v.rsoEmail !== undefined) patch.rso_email = v.rsoEmail;
  if (v.outcomeNote !== undefined) patch.outcome_note = v.outcomeNote;
  if (Object.keys(patch).length === 0)
    return fail("invalid", "Nothing to change.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("finance_requests")
    .update(patch)
    .eq("id", v.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You can't change that request.");
  refresh();
  return ok({ id: data.id });
}

async function recordAction(
  v: ReturnType<typeof addFinanceActionSchema.parse>,
): Promise<ActionResult<{ id: string }>> {
  const supabase = await createClient();
  // One database call: the outcome note, approved amount and action are saved together or
  // not at all.
  const { data, error } = await supabase.rpc("record_finance_action", {
    p_request: v.financeRequestId,
    p_note: v.note,
    p_occurred_on: v.occurredOn ?? undefined,
    p_status: v.statusId ?? undefined,
    p_outcome_note: v.outcomeNote ?? undefined,
    p_approved_cents:
      v.approvedAmount === undefined || v.approvedAmount === null
        ? undefined
        : v.approvedAmount,
  });
  if (error) return { ok: false, error: toActionError(error) };
  refresh();
  return ok({ id: data as string });
}

/** Add a dated entry to the actions log, optionally moving the request to a status. */
export async function addFinanceAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const refused = await financeRefusal();
  if (refused) return refused;
  const parsed = addFinanceActionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  return recordAction(parsed.data);
}

/**
 * Move a request to another status. It is logged as an action (the log is the history), and
 * the database applies the status in the same statement. Closing without an outcome note
 * fails with `finance_outcome_required`.
 */
export async function changeFinanceStatus(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const refused = await financeRefusal();
  if (refused) return refused;
  const parsed = changeFinanceStatusSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  return recordAction(parsed.data);
}

/** Requests are archived, never deleted (D7). */
export async function setFinanceRequestArchived(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const refused = await financeRefusal();
  if (refused) return refused;
  const parsed = archiveFinanceRequestSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("finance_requests")
    .update({ is_archived: parsed.data.archived })
    .eq("id", parsed.data.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You can't change that request.");
  refresh();
  return ok({ id: data.id });
}

// Documents: the same two-step upload as everywhere (documents.ts), behind the finance check.

export async function prepareFinanceDocumentUpload(
  input: unknown,
): ReturnType<typeof prepareDocumentUpload> {
  const refused = await financeRefusal();
  if (refused) return refused;
  return prepareDocumentUpload(input);
}

export async function attachFinanceFile(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const refused = await financeRefusal();
  if (refused) return refused;
  const parsed = attachFinanceFileSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { financeRequestId, ...rest } = parsed.data;
  return attachUploadedFile({
    ...rest,
    to: { type: "finance_request", id: financeRequestId },
  });
}

export async function attachFinanceLink(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const refused = await financeRefusal();
  if (refused) return refused;
  const parsed = attachFinanceLinkSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { financeRequestId, ...rest } = parsed.data;
  return attachLink({
    ...rest,
    to: { type: "finance_request", id: financeRequestId },
  });
}

export async function discardFinanceUpload(
  input: unknown,
): Promise<ActionResult<{ ok: true }>> {
  const refused = await financeRefusal();
  if (refused) return refused;
  return discardUpload(input);
}

/** Detach a document from the request (removes the link; the document is kept). */
export async function detachFinanceDocument(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const refused = await financeRefusal();
  if (refused) return refused;
  const parsed = detachFinanceDocumentSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { linkId, financeRequestId } = parsed.data;
  const supabase = await createClient();
  // The link must be a document attached to this very request, not any link by id.
  const { data: link } = await supabase
    .from("record_links_both")
    .select("link_id")
    .eq("link_id", linkId)
    .eq("record_type", "finance_request")
    .eq("record_id", financeRequestId)
    .eq("linked_type", "document")
    .maybeSingle();
  if (!link) return fail("not_found", "That document isn't attached here.");
  const { data, error } = await supabase
    .from("record_links")
    .delete()
    .eq("id", linkId)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You can't remove that document.");
  refresh();
  return ok({ id: data.id });
}

/** Link a finance request to an initiative, communication, decision, contact or department. */
export async function linkFinanceRecord(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const refused = await financeRefusal();
  if (refused) return refused;
  const parsed = linkFinanceRecordSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { financeRequestId, to } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("record_links")
    .insert({
      a_type: "finance_request",
      a_id: financeRequestId,
      b_type: to.type,
      b_id: to.id,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505")
      return fail("conflict", "Those records are already linked.");
    return { ok: false, error: toActionError(error) };
  }
  refresh();
  return ok({ id: data.id });
}

/** Remove a link between a finance request and another record. */
export async function unlinkFinanceRecord(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const refused = await financeRefusal();
  if (refused) return refused;
  const parsed = unlinkFinanceRecordSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { linkId, financeRequestId } = parsed.data;
  const supabase = await createClient();
  const { data: link } = await supabase
    .from("record_links_both")
    .select("link_id")
    .eq("link_id", linkId)
    .eq("record_type", "finance_request")
    .eq("record_id", financeRequestId)
    .maybeSingle();
  if (!link) return fail("not_found", "That link isn't on this request.");
  const { data, error } = await supabase
    .from("record_links")
    .delete()
    .eq("id", linkId)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", "You can't remove that link.");
  refresh();
  return ok({ id: data.id });
}
