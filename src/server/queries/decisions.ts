import "server-only";
import { createClient } from "@/lib/supabase/server";
import { safeSearch } from "@/server/queries/directory";

export type DecisionRow = {
  id: string;
  ref: string;
  title: string;
  decidedOn: string;
  decidedBy: string;
  description: string | null;
  createdBy: string | null;
};

const COLUMNS =
  "id, ref, title, decided_on, decided_by, description, created_by";

type Raw = {
  id: string;
  ref: string;
  title: string;
  decided_on: string;
  decided_by: string;
  description: string | null;
  created_by: string | null;
};

function toRow(r: Raw): DecisionRow {
  return {
    id: r.id,
    ref: r.ref,
    title: r.title,
    decidedOn: r.decided_on,
    decidedBy: r.decided_by,
    description: r.description,
    createdBy: r.created_by,
  };
}

/** Decisions, newest first. `q` matches the ID, title, decided-by text or description. */
export async function listDecisions(q: string): Promise<DecisionRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("decisions")
    .select(COLUMNS)
    .order("decided_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);
  const needle = safeSearch(q);
  if (needle)
    query = query.or(
      `title.ilike.%${needle}%,ref.ilike.%${needle}%,decided_by.ilike.%${needle}%,description.ilike.%${needle}%`,
    );
  const { data } = await query.throwOnError();
  return (data ?? []).map(toRow);
}

export async function getDecision(ref: string): Promise<DecisionRow | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("decisions")
    .select(COLUMNS)
    .eq("ref", ref)
    .maybeSingle()
    .throwOnError();
  return data ? toRow(data) : null;
}
