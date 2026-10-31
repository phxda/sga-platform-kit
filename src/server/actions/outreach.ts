"use server";

import { fail, invalidInput, ok, type ActionResult } from "@/lib/action-result";
import { toActionError, type DbError } from "@/lib/db-errors";
import {
  outreachTargetSchema,
  type OutreachBrief,
} from "@/lib/schemas/outreach";
import { getOutreachBrief } from "@/server/queries/outreach";

/**
 * The brief for the contact or department just chosen in the log form (task 3.12). A read,
 * so it is a Server Action only because the form calls it from the browser; row security
 * applies as for any read. Null data means the record is gone or not visible.
 */
export async function loadOutreachBrief(
  input: unknown,
): Promise<ActionResult<OutreachBrief | null>> {
  const parsed = outreachTargetSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  try {
    return ok(
      await getOutreachBrief(
        parsed.data.contactId
          ? { contactId: parsed.data.contactId }
          : { departmentId: parsed.data.departmentId! },
      ),
    );
  } catch (error) {
    if (error && typeof error === "object" && "code" in error)
      return { ok: false, error: toActionError(error as DbError) };
    return fail("unknown", "Couldn't load what SGA already knows about them.");
  }
}
