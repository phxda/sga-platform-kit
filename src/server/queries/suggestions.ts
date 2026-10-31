import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  relatedSuggestionsSchema,
  type RelatedSuggestions,
} from "@/lib/schemas/suggestions";

// Related-record suggestions (task 3.13): one call to public.related_suggestions under the
// caller's session, so row security decides which records may be suggested.

export async function getRelatedSuggestions(input: {
  subject: string;
  summary: string;
  contactId?: string;
  departmentId?: string;
}): Promise<RelatedSuggestions> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("related_suggestions", {
    p_subject: input.subject,
    p_summary: input.summary,
    ...(input.contactId ? { p_contact_id: input.contactId } : {}),
    ...(input.departmentId ? { p_department_id: input.departmentId } : {}),
  });
  if (error) throw error;
  return relatedSuggestionsSchema.parse(data);
}
