"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import type { Json, TablesUpdate } from "@/lib/database.types";
import { toActionError } from "@/lib/db-errors";
import { localToIso } from "@/lib/dates";
import { isEmptyValue } from "@/lib/custom-fields/types";
import { recordFromPath } from "@/lib/quick-actions";
import type { RecordType } from "@/lib/record-types";
import {
  commitmentSchema,
  commitmentStatusSchema,
  communicationFieldSchema,
  communicationSchema,
  participantSchema,
  responseSchema,
} from "@/lib/schemas/communication";
import { createClient } from "@/lib/supabase/server";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import {
  getCommunicationOptions,
  type CommunicationOptions,
} from "@/server/queries/communications";
import { autofillOffered } from "@/server/autofill/run";
import { getAutofillGate, hasAutofillKey } from "@/server/queries/autofill";
import { searchLinkable } from "@/server/queries/links";
import { getMyAccess } from "@/server/queries/members";
import type { CustomFieldDef } from "@/lib/custom-fields/types";
import { can } from "@/lib/permissions";

// Writes for the communications log (task 3.9). Row security decides who may log
// (log_records) and who may edit a communication (can_edit_communication, mirrored by
// canEditCommunication); the closure rule (SG002) holds on every route. Each action is one
// statement or one RPC, so it is one transaction.

const NOT_FOUND = "That communication wasn't found.";
const NOT_ALLOWED = "You can't edit this communication.";

async function statusKinds() {
  const { statuses } = await getCommunicationOptions();
  return statuses.map((s) => ({ id: s.id, kind: s.kind }));
}

function clean(values: Record<string, unknown>): Record<string, Json> {
  return Object.fromEntries(
    Object.entries(values).filter(([, v]) => !isEmptyValue(v)),
  ) as Record<string, Json>;
}

// ---------------------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------------------

export async function logCommunication(
  input: unknown,
): Promise<ActionResult<{ id: string; ref: string; taskId: string | null }>> {
  const [defs, statuses] = await Promise.all([
    getCustomFieldDefs("communication"),
    statusKinds(),
  ]);
  const parsed = communicationSchema({ defs, statuses }).safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("log_communication", {
      p: {
        contact_id: v.contactId,
        channel_id: v.channelId,
        subject: v.subject,
        summary: v.summary,
        status_id: v.statusId,
        // Left out so the database defaults them: now, and the signed-in member.
        ...(v.occurredOn
          ? {
              occurred_on: v.occurredOn,
              occurred_time: v.occurredTime ?? "12:00",
            }
          : {}),
        ...(v.responsibleMemberId
          ? { responsible_member_id: v.responsibleMemberId }
          : {}),
        questions_raised: v.questionsRaised,
        source_url: v.sourceUrl,
        outcome: v.outcome,
        closure_notes: v.closureNotes,
        custom_fields: clean(v.customFields),
        participants: v.participants,
        commitments: v.commitments.map((c) => ({
          party: c.party,
          description: c.description,
          due_date: c.dueDate,
        })),
        ...(v.followUpDate
          ? {
              follow_up: {
                title: v.nextAction,
                due_date: v.followUpDate,
              },
            }
          : {}),
        links: v.links,
      },
    })
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok({ id: data.id, ref: data.ref, taskId: data.task_id });
}

export type LogFormData = {
  options: CommunicationOptions;
  defs: CustomFieldDef[];
  meId: string | null;
  canLog: boolean;
  /** Autofill is on in Settings and a key is set: show "Fill from screenshot or PDF". */
  autofill: boolean;
  /** Set from the page the form was opened on. */
  prelink: {
    contactId: string | null;
    links: {
      type: RecordType;
      id: string;
      ref: string | null;
      title: string;
    }[];
  };
};

/**
 * Everything the log sheet needs, loaded when it opens (it is offered on every page, so
 * the page does not load it). `pathname` is the page it opens over: a contact page
 * pre-selects the contact; an initiative, department or decision page pre-links it; a
 * communication page pre-links it and pre-selects its contact.
 */
export async function loadLogFormData(
  pathname: unknown,
): Promise<ActionResult<LogFormData>> {
  const access = await getMyAccess();
  if (!can(access, "log_records") || !access.memberId)
    return fail(
      "forbidden",
      "You don't have permission to log communications.",
    );
  const [options, defs, gate] = await Promise.all([
    getCommunicationOptions(),
    getCustomFieldDefs("communication"),
    getAutofillGate(),
  ]);
  const prelink: LogFormData["prelink"] = { contactId: null, links: [] };
  const parsed = typeof pathname === "string" ? recordFromPath(pathname) : null;
  if (parsed) {
    const [found] = await searchLinkable(parsed.ref, [parsed.type], 1);
    if (found) {
      if (found.type === "contact") prelink.contactId = found.id;
      else
        prelink.links.push({
          type: found.type,
          id: found.id,
          ref: found.ref,
          title: found.title,
        });
      // Over a communication (a reply, the meeting it led to): the same contact.
      if (found.type === "communication") {
        const supabase = await createClient();
        const { data } = await supabase
          .from("communications")
          .select("contact_id")
          .eq("id", found.id)
          .maybeSingle();
        prelink.contactId = data?.contact_id ?? null;
      }
    }
  }
  return ok({
    options,
    defs,
    meId: access.memberId,
    canLog: true,
    autofill: autofillOffered(gate, hasAutofillKey()),
    prelink,
  });
}

// ---------------------------------------------------------------------------------------
// Editing in place
// ---------------------------------------------------------------------------------------

export async function editCommunicationField(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = communicationFieldSchema({
    statuses: await statusKinds(),
  }).safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();

  let changes: TablesUpdate<"communications">;
  switch (v.field) {
    case "subject":
      changes = { subject: v.value };
      break;
    case "summary":
      changes = { summary: v.value };
      break;
    case "questionsRaised":
      changes = { questions_raised: v.value };
      break;
    case "sourceUrl":
      changes = { source_url: v.value };
      break;
    case "channelId":
      changes = { channel_id: v.value };
      break;
    case "departmentId":
      changes = { department_id: v.value };
      break;
    case "responsibleMemberId":
      changes = { responsible_member_id: v.value };
      break;
    case "occurredAt":
      changes = { occurred_at: localToIso(v.day, v.time) };
      break;
    case "contactId": {
      // The department follows the contact, as it does when logging.
      const { data: contact } = await supabase
        .from("contacts")
        .select("department_id")
        .eq("id", v.value)
        .maybeSingle();
      if (!contact) return fail("not_found", "That contact wasn't found.");
      changes = { contact_id: v.value, department_id: contact.department_id };
      break;
    }
    case "status": {
      const kind = (await statusKinds()).find((s) => s.id === v.statusId)?.kind;
      changes = {
        status_id: v.statusId,
        ...(kind === "closed"
          ? { outcome: v.outcome, closure_notes: v.closureNotes }
          : {}),
      };
      break;
    }
    case "closure":
      changes = { outcome: v.outcome, closure_notes: v.closureNotes };
      break;
  }
  const { data, error } = await supabase
    .from("communications")
    .update(changes)
    .eq("id", v.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("not_found", NOT_FOUND);
  revalidatePath("/", "layout");
  return ok({ id: data.id });
}

// ---------------------------------------------------------------------------------------
// Responses, commitments, participants
// ---------------------------------------------------------------------------------------

export async function addResponse(
  input: unknown,
): Promise<ActionResult<{ id: string; statusChanged: boolean }>> {
  const parsed = responseSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("add_communication_response", {
      p: {
        communication_id: v.communicationId,
        summary: v.summary,
        responder_contact_id: v.responderContactId,
        responder_name: v.responderContactId ? null : v.responderName,
        ...(v.receivedOn
          ? {
              received_at: localToIso(v.receivedOn, v.receivedTime ?? "12:00"),
            }
          : {}),
        mark_responded: v.markResponded,
      },
    })
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok({ id: data.id, statusChanged: data.status_changed });
}

export async function addCommitment(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = commitmentSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("communication_commitments")
    .insert({
      communication_id: v.communicationId,
      party: v.party,
      description: v.description,
      due_date: v.dueDate,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath("/", "layout");
  return ok({ id: data.id });
}

export async function setCommitmentStatus(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = commitmentStatusSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("communication_commitments")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", NOT_ALLOWED);
  revalidatePath("/", "layout");
  return ok({ id: data.id });
}

export async function addParticipant(
  input: unknown,
): Promise<ActionResult<{ memberId: string }>> {
  const parsed = participantSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.from("communication_participants").insert({
    communication_id: parsed.data.communicationId,
    member_id: parsed.data.memberId,
  });
  if (error) {
    if (error.code === "23505")
      return fail("conflict", "They're already listed.");
    return { ok: false, error: toActionError(error) };
  }
  revalidatePath("/", "layout");
  return ok({ memberId: parsed.data.memberId });
}

export async function removeParticipant(
  input: unknown,
): Promise<ActionResult<{ memberId: string }>> {
  const parsed = participantSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("communication_participants")
    .delete()
    .eq("communication_id", parsed.data.communicationId)
    .eq("member_id", parsed.data.memberId)
    .select("member_id")
    .maybeSingle();
  if (error) return { ok: false, error: toActionError(error) };
  if (!data) return fail("forbidden", NOT_ALLOWED);
  revalidatePath("/", "layout");
  return ok({ memberId: data.member_id });
}
