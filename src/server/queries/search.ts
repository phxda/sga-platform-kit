import "server-only";
import { hasFinanceAccess } from "@/server/finance-access";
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
  const types = options.types?.filter(
    (t) => t !== "finance_request" && t !== "minutes",
  );
  const wantsFinance =
    !options.types || options.types.includes("finance_request");
  const wantsMinutes = !options.types || options.types.includes("minutes");
  // Finance requests come from their own function, which returns nothing to a caller
  // without finance access (and is not asked at all unless the caller has it).
  const [main, finance, minutes] = await Promise.all([
    options.types && types?.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .rpc("search", {
            p_query: text,
            ...(types ? { p_types: [...types] } : {}),
            ...(options.limit ? { p_limit: options.limit } : {}),
          })
          .throwOnError(),
    wantsFinance && (await hasFinanceAccess())
      ? supabase
          .rpc("search_finance", {
            p_query: text,
            ...(options.limit ? { p_limit: options.limit } : {}),
          })
          .throwOnError()
      : Promise.resolve({ data: [], error: null }),
    // Only the minutes the caller may read: the uploader, the committee and Leadership.
    wantsMinutes
      ? supabase
          .rpc("search_minutes", {
            p_query: text,
            ...(options.limit ? { p_limit: options.limit } : {}),
          })
          .throwOnError()
      : Promise.resolve({ data: [], error: null }),
  ]);
  return [
    ...(main.data ?? []),
    ...(finance.data ?? []),
    ...(minutes.data ?? []),
  ].map((row) => toSearchResult(searchRowSchema.parse(row)));
}
