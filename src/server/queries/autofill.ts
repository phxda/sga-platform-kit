import { createClient } from "@/lib/supabase/server";
import type { Gate } from "@/server/autofill/run";

/** The autofill switch, limit and this month's calls, for anyone who can log records. */
export async function getAutofillGate(): Promise<Gate | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("autofill_gate");
  const row = data?.[0];
  if (error || !row) return null;
  return {
    enabled: row.enabled,
    monthlyLimit: row.monthly_limit,
    callsThisMonth: Number(row.calls),
  };
}

/**
 * Minutes use the same monthly count and key; the switch is "autofill on and minutes on"
 * (Settings > Autofill has a separate switch for minutes).
 */
export async function getMinutesGate(): Promise<Gate | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("minutes_gate");
  const row = data?.[0];
  if (error || !row) return null;
  return {
    enabled: row.enabled,
    monthlyLimit: row.monthly_limit,
    callsThisMonth: Number(row.calls),
  };
}

export function hasAutofillKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}
