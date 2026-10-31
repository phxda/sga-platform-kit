import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  outreachBriefSchema,
  type OutreachBrief,
  type OutreachTarget,
} from "@/lib/schemas/outreach";

// "Before you reach out" (task 3.12): one call to public.outreach_brief, under the caller's
// session, so row security decides what the brief may show. Null when the record does not
// exist or the caller cannot see it.

export async function getOutreachBrief(
  target: OutreachTarget,
): Promise<OutreachBrief | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("outreach_brief", {
    ...(target.contactId ? { p_contact_id: target.contactId } : {}),
    ...(target.departmentId ? { p_department_id: target.departmentId } : {}),
  });
  if (error) throw error;
  if (data === null) return null;
  return outreachBriefSchema.parse(data);
}
