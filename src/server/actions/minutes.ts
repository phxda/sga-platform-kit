"use server";

import { revalidatePath } from "next/cache";
import { fail, invalidInput, type ActionResult } from "@/lib/action-result";
import { todayIso } from "@/lib/dates";
import {
  DOCUMENT_BUCKET,
  resolveMimeType,
  safeFileName,
} from "@/lib/documents";
import { minutesModel } from "@/lib/minutes";
import { can } from "@/lib/permissions";
import { processMinutesSchema } from "@/lib/schemas/minutes";
import { createClient } from "@/lib/supabase/server";
import { createMinutesClient, extractMinutes } from "@/server/minutes/extract";
import {
  runMinutes,
  type MinutesInput,
  type MinutesProcessed,
} from "@/server/minutes/run";
import { getAutofillGate, hasAutofillKey } from "@/server/queries/autofill";
import { getMemberDirectory, getMyAccess } from "@/server/queries/members";
import { listCommittees } from "@/server/queries/people";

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
      hasApiKey: hasAutofillKey(),
      envLimit: Number(process.env.AUTOFILL_MONTHLY_LIMIT),
      today: todayIso(),
      model: minutesModel(),
      getGate: getAutofillGate,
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
    // Nothing was saved, so don't leave the uploaded file behind.
    if (objectPath) await bucket.remove([objectPath]).catch(() => undefined);
    return result;
  }
  revalidatePath("/", "layout");
  return result;
}
