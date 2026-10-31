import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  MIN_QUERY_LENGTH,
  searchRowSchema,
  toSearchResult,
  type SearchResult,
  type SearchType,
} from "@/lib/search";

// Global search (task 4.2): one call to public.search under the caller's session, so row
// security decides which records may be listed. Notebook entries are never searched.

export async function searchAll(
  query: string,
  options: { types?: readonly SearchType[]; limit?: number } = {},
): Promise<SearchResult[]> {
  const text = query.trim();
  if (text.length < MIN_QUERY_LENGTH) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search", {
    p_query: text,
    ...(options.types ? { p_types: [...options.types] } : {}),
    ...(options.limit ? { p_limit: options.limit } : {}),
  });
  if (error) throw error;
  return (data ?? []).map((row) => toSearchResult(searchRowSchema.parse(row)));
}
