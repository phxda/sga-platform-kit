import "server-only";
import { cache } from "react";
import type { Filters } from "@/lib/filters";
import { createClient } from "@/lib/supabase/server";

export type Period = { from: string; to: string };

/**
 * The default period (ARCHITECTURE.md 7): the term containing today, else the most recently
 * ended term, else the last 120 days. One SQL function, so lists and metrics agree.
 */
export const getDefaultPeriod = cache(async (): Promise<Period> => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("default_period").single().throwOnError();
  if (data) return { from: data.period_from, to: data.period_to };
  const today = new Date().toISOString().slice(0, 10);
  return { from: today, to: today };
});

/** The period a list uses: the filters' own range, filling gaps from the default. */
export async function resolvePeriod(filters: Filters): Promise<Period> {
  if (filters.from && filters.to) return { from: filters.from, to: filters.to };
  const fallback = await getDefaultPeriod();
  return { from: filters.from ?? fallback.from, to: filters.to ?? fallback.to };
}
