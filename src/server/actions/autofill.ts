"use server";

import { fail, type ActionResult } from "@/lib/action-result";
import type { AutofillSuggestion } from "@/lib/autofill";
import { todayIso } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import {
  createAutofillClient,
  extractCommunication,
} from "@/server/autofill/extract";
import { runAutofill } from "@/server/autofill/run";
import { getAutofillGate, hasAutofillKey } from "@/server/queries/autofill";
import { getCommunicationOptions } from "@/server/queries/communications";
import { getMyAccess } from "@/server/queries/members";

/**
 * "Fill from screenshot or PDF" (task 9.1): reads the uploaded file and returns suggested
 * values for the communication form. It saves nothing; the person checks the form and logs
 * it as usual. Every call, successful or not, is recorded for the limit and Settings usage.
 */
export async function autofillCommunication(
  formData: FormData,
): Promise<ActionResult<AutofillSuggestion>> {
  const access = await getMyAccess();
  if (!can(access, "log_records") || !access.memberId)
    return fail(
      "forbidden",
      "You don't have permission to log communications.",
    );
  const file = formData.get("file");
  if (!(file instanceof File))
    return fail("invalid", "Choose a screenshot or PDF.");

  const [options, supabase] = await Promise.all([
    getCommunicationOptions(),
    createClient(),
  ]);
  const envLimit = Number(process.env.AUTOFILL_MONTHLY_LIMIT);
  return runAutofill(
    {
      hasApiKey: hasAutofillKey(),
      envLimit,
      today: todayIso(),
      getGate: getAutofillGate,
      logCall: async (call) => {
        const { error } = await supabase.from("autofill_calls").insert({
          model: "claude-haiku-5-5",
          file_type: call.fileType,
          input_tokens: call.inputTokens,
          output_tokens: call.outputTokens,
          succeeded: call.succeeded,
          error_code: call.errorCode,
        });
        if (error) throw new Error(`autofill_calls: ${error.message}`);
      },
      extract: (f, today) =>
        extractCommunication(createAutofillClient(), f, today),
      contacts: options.contacts.map((c) => ({ id: c.id, name: c.name })),
      channels: options.channels
        .filter((c) => !c.isArchived)
        .map((c) => ({ id: c.id, kind: c.kind, isDefault: c.isDefault })),
    },
    {
      mediaType: file.type,
      size: file.size,
      base64: async () =>
        Buffer.from(await file.arrayBuffer()).toString("base64"),
    },
  );
}
