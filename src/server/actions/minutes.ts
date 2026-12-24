"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import type { Json } from "@/lib/database.types";
import { todayIso } from "@/lib/dates";
import { toActionError } from "@/lib/db-errors";
import {
  DOCUMENT_BUCKET,
  resolveMimeType,
  safeFileName,
} from "@/lib/documents";
import {
  defaultCategoryId,
  minutesModel,
  minutesSourceLine,
} from "@/lib/minutes";
import { can } from "@/lib/permissions";
import { initiativeSchema } from "@/lib/schemas/initiative";
import {
  acceptMinutesSchema,
  processMinutesSchema,
  rejectMinutesSchema,
  removeMinutesSchema,
  type AcceptItemInput,
} from "@/lib/schemas/minutes";
import { createTaskSchema } from "@/lib/schemas/tasks";
import type { StatusKind } from "@/lib/status-kinds";
import { createClient } from "@/lib/supabase/server";
import { createMinutesClient, extractMinutes } from "@/server/minutes/extract";
import {
  runMinutes,
  type MinutesInput,
  type MinutesProcessed,
} from "@/server/minutes/run";
import { getMinutesGate } from "@/server/queries/autofill";
import { hasMinutesKey } from "@/server/queries/minutes";
import { getConfigList } from "@/server/queries/config-lists";
import { getCustomFieldDefs } from "@/server/queries/custom-fields";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { listCommittees } from "@/server/queries/people";

type Db = Awaited<ReturnType<typeof createClient>>;

/** True when the object is this person's own upload and no documents row claims its id. */
async function ownsFreshUpload(
  supabase: Db,
  documentId: string,
  name: string,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_fresh_own_upload", {
    p_document_id: documentId,
    p_name: name,
  });
  return !error && data === true;
}

/**
 * Reads a committee's minutes and stores the action items it finds as suggestions (task
 * 12.1). Pasted text comes in the request; a file was uploaded to Storage first (the same
 * two steps as any document) and is read from there under the person's session. Nothing is
 * created from a suggestion here: a person accepts, edits or rejects each one (task 12.2).
 *
 * All or nothing: if anything fails, no minutes, document or suggestion row exists and the
 * uploaded object is removed. Every call that reaches the AI service is recorded for the
 * shared monthly limit and the Settings usage.
 */
export async function processMinutes(
  input: unknown,
): Promise<ActionResult<MinutesProcessed>> {
  const access = await getMyAccess();
  if (!can(access, "log_records") || !access.memberId)
    return fail("forbidden", "You don't have permission to upload minutes.");
  const parsed = processMinutesSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { committeeId, meetingDate, title, source } = parsed.data;

  const supabase = await createClient();
  const bucket = supabase.storage.from(DOCUMENT_BUCKET);

  let runInput: MinutesInput;
  let objectPath: string | null = null;
  if (source.kind === "text") {
    runInput = {
      committeeId,
      meetingDate,
      title,
      source: { kind: "text", text: source.text },
    };
  } else {
    const name = safeFileName(source.fileName);
    const path = `${source.documentId}/${name}`;
    const { data: listed } = await bucket.list(source.documentId, {
      limit: 10,
    });
    const object = listed?.find((o) => o.name === name);
    if (!object)
      return fail("not_found", "The upload didn't finish. Try again.");
    // Only a file the caller just uploaded and no document claims yet may be read, sent to
    // the AI service or removed afterwards. An existing document's file is never touched.
    if (!(await ownsFreshUpload(supabase, source.documentId, name)))
      return fail(
        "forbidden",
        "That file can't be read as minutes. Upload it again as new minutes.",
      );
    objectPath = path;
    const size = Number(object.metadata?.size ?? 0);
    const mediaType =
      resolveMimeType(name, String(object.metadata?.mimetype ?? "")) ?? "";
    runInput = {
      committeeId,
      meetingDate,
      title,
      source: {
        kind: "file",
        mediaType,
        size,
        read: async () => {
          const { data, error } = await bucket.download(path);
          if (error || !data) throw new Error("download failed");
          return new Uint8Array(await data.arrayBuffer());
        },
        document: {
          id: source.documentId,
          title,
          storage_path: path,
          mime_type: mediaType,
          size_bytes: size,
        },
      },
    };
  }

  const [committees, directory] = await Promise.all([
    listCommittees(),
    getMemberDirectory(),
  ]);
  const result = await runMinutes(
    {
      hasApiKey: hasMinutesKey(),
      envLimit: Number(process.env.AUTOFILL_MONTHLY_LIMIT),
      today: todayIso(),
      model: minutesModel(),
      getGate: getMinutesGate,
      logCall: async (call) => {
        const { error } = await supabase.from("autofill_calls").insert({
          feature: call.feature,
          model: call.model,
          file_type: call.fileType,
          input_tokens: call.inputTokens,
          output_tokens: call.outputTokens,
          succeeded: call.succeeded,
          error_code: call.errorCode,
        });
        if (error) throw new Error(`autofill_calls: ${error.message}`);
      },
      extract: (s, context) =>
        extractMinutes(createMinutesClient(), s, context),
      save: async (plan) => {
        const { data, error } = await supabase.rpc("create_minutes", {
          p_committee_id: plan.committeeId,
          p_meeting_date: plan.meetingDate,
          p_title: plan.title,
          p_model: plan.model,
          // The function takes null for "no pasted text"; the generated type is stricter.
          p_pasted_text: plan.pastedText as string,
          p_document: plan.document,
          p_suggestions: plan.suggestions.map((s) => ({
            ...s,
          })),
        });
        if (error || !data) throw new Error(error?.message ?? "no id");
        return data;
      },
      committees: committees.map((c) => ({ id: c.id, name: c.name })),
      members: directory
        .filter((m) => m.active)
        .map((m) => ({ id: m.id, name: m.name })),
    },
    runInput,
  );

  if (!result.ok) {
    // Nothing was saved, so don't leave the uploaded file behind. Check again that it is
    // still an unclaimed upload of this person's: only then is it one this call created.
    if (
      objectPath &&
      source.kind === "file" &&
      (await ownsFreshUpload(
        supabase,
        source.documentId,
        safeFileName(source.fileName),
      ))
    )
      await bucket.remove([objectPath]).catch(() => undefined);
    return result;
  }
  revalidatePath("/", "layout");
  return result;
}

// ---------------------------------------------------------------------------------------
// Review: accept and reject (task 12.2)
// ---------------------------------------------------------------------------------------

export type AcceptOutcome =
  | { suggestionId: string; ok: true; kind: "task" | "initiative"; ref: string }
  | {
      suggestionId: string;
      ok: false;
      message: string;
      /** By the review form's field names: title, description, ownerId, dueDate, lead, categoryId. */
      fieldErrors: Record<string, string[]>;
    };

/** Names the review form uses for the schemas' field paths. */
const FORM_FIELD: Record<string, string> = {
  details: "description",
  targetDate: "dueDate",
};

function refused(
  suggestionId: string,
  message: string,
  fieldErrors: Record<string, string[]> = {},
): AcceptOutcome {
  const renamed: Record<string, string[]> = {};
  for (const [key, messages] of Object.entries(fieldErrors))
    renamed[FORM_FIELD[key] ?? key] = messages;
  return { suggestionId, ok: false, message, fieldErrors: renamed };
}

const TASK_DETAILS_MAX = 2000;

/**
 * Creates what the person accepted. Each item is checked with the schema its normal form
 * uses (createTaskSchema, initiativeSchema) and saved by public.accept_minutes_suggestion,
 * which creates the record through the usual route and marks the suggestion accepted in one
 * transaction. An item that fails stays pending with its reasons, and the others still go
 * through: the outcome of each is returned.
 */
export async function acceptMinutesSuggestions(
  input: unknown,
): Promise<ActionResult<{ outcomes: AcceptOutcome[] }>> {
  const access = await getMyAccess();
  if (!can(access, "log_records") || !access.memberId)
    return fail("forbidden", "You don't have permission to accept items.");
  const parsed = acceptMinutesSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { minutesId, items } = parsed.data;

  const supabase = await createClient();
  const { data: minutes } = await supabase
    .from("meeting_minutes")
    .select("id, meeting_date, committee_id, committees(name)")
    .eq("id", minutesId)
    .maybeSingle();
  if (!minutes) return fail("not_found", "Those minutes weren't found.");
  const { data: stored } = await supabase
    .from("minutes_suggestions")
    .select("id, kind, status")
    .eq("minutes_id", minutesId)
    .in(
      "id",
      items.map((i) => i.suggestionId),
    );
  const byId = new Map((stored ?? []).map((s) => [s.id, s]));
  const source = minutesSourceLine({
    committeeName: minutes.committees?.name ?? "",
    meetingDate: minutes.meeting_date,
  });

  const needsInitiatives = items.some(
    (i) => byId.get(i.suggestionId)?.kind === "initiative",
  );
  const [defs, statusList, categoryList] = needsInitiatives
    ? await Promise.all([
        getCustomFieldDefs("initiative"),
        getConfigList("initiative_statuses", true),
        getConfigList("categories", true),
      ])
    : [[], [], []];
  const statuses = statusList.map((s) => ({
    id: s.id,
    kind: s.kind as StatusKind,
  }));
  const openStatus =
    statusList.find(
      (s) => s.isDefault && s.kind !== "done" && s.kind !== "discontinued",
    ) ?? statusList.find((s) => s.kind !== "done" && s.kind !== "discontinued");
  const fallbackCategory = defaultCategoryId(
    categoryList.map((c) => ({
      id: c.id,
      label: c.label,
      committeeId: c.committeeId,
    })),
    minutes.committee_id,
  );

  const outcomes: AcceptOutcome[] = [];
  // One at a time: each is its own transaction and numbering stays in order.
  for (const item of items) {
    const current = byId.get(item.suggestionId);
    if (!current) {
      outcomes.push(refused(item.suggestionId, "That item wasn't found."));
      continue;
    }
    if (current.status !== "pending") {
      outcomes.push(
        refused(item.suggestionId, "That item has already been decided."),
      );
      continue;
    }
    outcomes.push(
      current.kind === "task"
        ? await acceptTask(supabase, item, source)
        : await acceptInitiative(supabase, item, {
            source,
            defs,
            statuses,
            statusId: openStatus?.id ?? "",
            categoryId: item.categoryId || fallbackCategory,
            committeeId: minutes.committee_id,
          }),
    );
  }
  // Also when all were refused: someone else may have decided them, so show the current list.
  revalidatePath("/", "layout");
  return ok({ outcomes });
}

async function callAccept(
  supabase: Db,
  item: AcceptItemInput,
  edit: Json,
  record: Json,
): Promise<AcceptOutcome> {
  const { data, error } = await supabase
    .rpc("accept_minutes_suggestion", {
      p_suggestion_id: item.suggestionId,
      p_edit: edit,
      p_record: record,
    })
    .single();
  if (error || !data) {
    const mapped = toActionError(error ?? {});
    return refused(item.suggestionId, mapped.message, mapped.fieldErrors);
  }
  return {
    suggestionId: item.suggestionId,
    ok: true,
    kind: data.kind === "task" ? "task" : "initiative",
    ref: data.ref,
  };
}

async function acceptTask(
  supabase: Db,
  item: AcceptItemInput,
  source: string,
): Promise<AcceptOutcome> {
  const description = item.description.trim();
  const details = description ? `${description}\n\n${source}` : source;
  if (details.length > TASK_DETAILS_MAX)
    return refused(item.suggestionId, "Shorten the description.", {
      details: [
        `Keep the description under ${TASK_DETAILS_MAX - source.length - 2} characters for a task.`,
      ],
    });
  const parsed = createTaskSchema.safeParse({
    title: item.title,
    details,
    ownerId: item.ownerId,
    dueDate: item.dueDate,
  });
  if (!parsed.success) {
    const failed = invalidInput(parsed.error);
    return refused(
      item.suggestionId,
      failed.ok ? "" : failed.error.message,
      failed.ok ? {} : failed.error.fieldErrors,
    );
  }
  const v = parsed.data;
  return callAccept(
    supabase,
    item,
    {
      title: v.title,
      description,
      owner_member_id: v.ownerId,
      due_date: v.dueDate,
    },
    {
      title: v.title,
      details: v.details,
      owner_id: v.ownerId,
      due_date: v.dueDate,
    },
  );
}

async function acceptInitiative(
  supabase: Db,
  item: AcceptItemInput,
  context: {
    source: string;
    defs: Awaited<ReturnType<typeof getCustomFieldDefs>>;
    statuses: { id: string; kind: StatusKind }[];
    statusId: string;
    categoryId: string;
    committeeId: string;
  },
): Promise<AcceptOutcome> {
  const lead = item.lead || (item.ownerId ? `member:${item.ownerId}` : "");
  const parsed = initiativeSchema({
    mode: "create",
    defs: context.defs,
    statuses: context.statuses,
  }).safeParse({
    title: item.title,
    description: item.description,
    originatingMemberId: "",
    lead,
    // The committee that took the action backs it, whoever leads.
    coLeads: [],
    supporters: [`committee:${context.committeeId}`],
    targetDate: item.dueDate,
    startDate: "",
    statusId: context.statusId,
    categoryId: context.categoryId,
    notes: context.source,
    outcomeId: "",
    outcomeExplanation: "",
    customFields: {},
  });
  if (!parsed.success) {
    const failed = invalidInput(parsed.error);
    const fieldErrors = failed.ok ? {} : (failed.error.fieldErrors ?? {});
    const custom = Object.keys(fieldErrors).some((k) =>
      k.startsWith("customFields."),
    );
    return refused(
      item.suggestionId,
      custom
        ? "Settings require extra fields on initiatives. Create this one with New initiative."
        : failed.ok
          ? ""
          : failed.error.message,
      fieldErrors,
    );
  }
  const v = parsed.data;
  const owners = (list: { kind: string; id: string }[]) =>
    list.map(({ kind, id }) => ({ kind, id }));
  return callAccept(
    supabase,
    item,
    {
      title: v.title,
      description: v.description,
      owner_member_id: v.lead.kind === "member" ? v.lead.id : null,
      due_date: v.targetDate,
    },
    {
      title: v.title,
      description: v.description,
      category_id: v.categoryId,
      status_id: v.statusId,
      start_date: v.startDate,
      target_date: v.targetDate,
      notes: v.notes,
      custom_fields: {},
      lead: { kind: v.lead.kind, id: v.lead.id },
      co_leads: owners(v.coLeads),
      supporters: owners(v.supporters),
    },
  );
}

/** Rejects the chosen items. A rejection is final, so nothing is created and nothing can be undone. */
export async function rejectMinutesSuggestions(
  input: unknown,
): Promise<ActionResult<{ rejected: number }>> {
  const access = await getMyAccess();
  if (!can(access, "log_records") || !access.memberId)
    return fail("forbidden", "You don't have permission to reject items.");
  const parsed = rejectMinutesSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("minutes_suggestions")
    .update({ status: "rejected" })
    .eq("minutes_id", parsed.data.minutesId)
    .in("id", parsed.data.ids)
    .eq("status", "pending")
    .select("id");
  if (error) return { ok: false, error: toActionError(error) };
  if (!data?.length)
    return fail("conflict", "Those items have already been decided.");
  revalidatePath("/", "layout");
  return ok({ rejected: data.length });
}

/**
 * Removes a set of minutes (task 15.1). Leadership only; the database checks it again.
 * public.remove_minutes deletes the minutes, their suggestions and the file's documents row
 * in one transaction and writes the audit entry; tasks and initiatives already made from
 * accepted suggestions stay. The stored file is then removed from Storage (Storage objects
 * go through its API). If that step fails the minutes are already gone and nothing refers
 * to the object, so the result says so instead of pretending nothing happened.
 */
export async function removeMinutes(
  input: unknown,
): Promise<ActionResult<{ committeeId: string; fileRemoved: boolean }>> {
  const access = await getMyAccess();
  if (!can(access, "edit_any_record") || !access.memberId)
    return fail("forbidden", "Only Leadership can remove minutes.");
  const parsed = removeMinutesSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { data: minutes } = await supabase
    .from("meeting_minutes")
    .select("committee_id")
    .eq("id", parsed.data.minutesId)
    .maybeSingle();
  if (!minutes) return fail("not_found", "Those minutes weren't found.");

  const { data, error } = await supabase
    .rpc("remove_minutes", { p_minutes_id: parsed.data.minutesId })
    .single();
  if (error) return { ok: false, error: toActionError(error) };

  let fileRemoved = true;
  if (data?.storage_path) {
    const { error: removeError } = await supabase.storage
      .from(DOCUMENT_BUCKET)
      .remove([data.storage_path]);
    fileRemoved = !removeError;
  }
  revalidatePath("/", "layout");
  return ok({ committeeId: minutes.committee_id, fileRemoved });
}
