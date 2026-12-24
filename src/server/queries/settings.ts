import "server-only";
import { cache } from "react";
import type { ConfigListKey } from "@/lib/config-lists";
import { logoUrl } from "@/lib/branding";
import { createClient } from "@/lib/supabase/server";

/** The singleton settings row, read on every request so a change applies on the next page load. */
export const getSettings = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("settings")
    .select(
      "overdue_update_days, escalation_delay_days, finance_stall_days, logo_path, autofill_enabled, autofill_monthly_limit, minutes_enabled",
    )
    .eq("id", true)
    .single();
  if (error) throw new Error(`settings: ${error.message}`);
  return data;
});

/** The logo's public URL, or null for the "SGA LOGO" placeholder (D8), also when the read fails. */
export const getLogoSrc = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_branding");
  return logoUrl(data);
});

export async function getEscalationPositionIds(): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("escalation_recipient_positions")
    .select("position_id")
    .throwOnError();
  return (data ?? []).map((r) => r.position_id);
}

export async function listPositions() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("positions")
    .select(
      "id, name, position_group, tier, requires_committee, requires_class_year, is_archived",
    )
    .order("sort_order")
    .order("name");
  if (error) throw new Error(`positions: ${error.message}`);
  return data ?? [];
}

/** Current assignments for the members screen. */
export async function listAssignments() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("member_positions")
    .select("id, member_id, class_year, positions(name), committees(name)")
    .is("ended_at", null);
  if (error) throw new Error(`member_positions: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id,
    memberId: row.member_id,
    label: [
      row.positions?.name,
      row.committees?.name,
      row.class_year ? String(row.class_year) : null,
    ]
      .filter(Boolean)
      .join(", "),
  }));
}

/** How many records use each entry of a list, by entry id. */
export async function getListUsage(
  list: ConfigListKey,
): Promise<Record<string, number>> {
  const supabase = await createClient();
  const { data } = await supabase
    .rpc("config_list_usage", { p_list: list })
    .throwOnError();
  return Object.fromEntries((data ?? []).map((r) => [r.id, Number(r.uses)]));
}

/** This month's autofill calls (D11). */
export async function getAutofillUsage() {
  const supabase = await createClient();
  const { data } = await supabase
    .rpc("autofill_usage_this_month")
    .throwOnError();
  const row = data?.[0];
  return {
    calls: Number(row?.calls ?? 0),
    succeeded: Number(row?.succeeded ?? 0),
  };
}

/** This month's calls split by feature (Leadership only; zeros otherwise). */
export async function getAiUsageSplit() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("ai_usage_this_month").throwOnError();
  const row = data?.[0];
  return {
    autofill: Number(row?.autofill_calls ?? 0),
    minutes: Number(row?.minutes_calls ?? 0),
  };
}

/** Effective monthly limit: the setting, else the environment default. */
export function effectiveAutofillLimit(setting: number | null): number {
  if (setting) return setting;
  const fromEnv = Number(process.env.AUTOFILL_MONTHLY_LIMIT);
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : 1000;
}
