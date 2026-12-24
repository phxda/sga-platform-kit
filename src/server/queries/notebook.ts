import "server-only";
import { cache } from "react";
import type { NotebookVisibility } from "@/lib/schemas/notebook";
import { createClient } from "@/lib/supabase/server";

// Reads for the notebook in My Work (task 6.3), under the caller's session. Row security does
// the work: a personal entry is readable by its owner only, on every route; a shared one is
// also readable by Leadership (`read_shared_notebooks`). These reads still say what they
// want (the caller's own entries, or other members' shared ones) rather than lean on that.
// Nothing else in the app reads `notebook_entries`: search never indexes it and no export
// includes it (see notebook-privacy.test.ts and supabase/tests/48-notebook-privacy.test.sql).

export type NotebookEntry = {
  id: string;
  visibility: NotebookVisibility;
  title: string;
  body: string;
  updatedAt: string;
};

export type SharedNotebookEntry = NotebookEntry & {
  ownerId: string;
  ownerName: string;
};

/** The most entries one list loads; the notebook says so when there are more. */
export const NOTEBOOK_LIMIT = 200;

/** The signed-in member's own entries, personal and shared, newest edit first. */
export const listMyNotebook = cache(
  async (memberId: string): Promise<NotebookEntry[]> => {
    const supabase = await createClient();
    const { data } = await supabase
      .from("notebook_entries")
      .select("id, visibility, title, body, updated_at")
      .eq("owner_id", memberId)
      .order("updated_at", { ascending: false })
      .order("id")
      .limit(NOTEBOOK_LIMIT)
      .throwOnError();
    return (data ?? []).map((r) => ({
      id: r.id,
      visibility: r.visibility,
      title: r.title ?? "",
      body: r.body,
      updatedAt: r.updated_at,
    }));
  },
);

/**
 * Other members' shared entries, for Leadership (`read_shared_notebooks`). The filter on
 * visibility is explicit: this list never asks for a personal entry. For anyone without the
 * capability, row security returns nothing.
 */
export async function listSharedByOthers(
  memberId: string,
): Promise<SharedNotebookEntry[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notebook_entries")
    .select(
      "id, visibility, title, body, updated_at, owner_id, owner:members!notebook_entries_owner_id_fkey(display_name)",
    )
    .eq("visibility", "shared")
    .neq("owner_id", memberId)
    .order("updated_at", { ascending: false })
    .order("id")
    .limit(NOTEBOOK_LIMIT)
    .throwOnError();
  return (data ?? []).map((r) => ({
    id: r.id,
    visibility: r.visibility,
    title: r.title ?? "",
    body: r.body,
    updatedAt: r.updated_at,
    ownerId: r.owner_id,
    ownerName: r.owner?.display_name ?? "A former member",
  }));
}
