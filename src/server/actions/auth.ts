"use server";

import { redirect } from "next/navigation";
import {
  messageForSignInCheck,
  SIGN_IN_SENT_MESSAGE,
  type SignInCheck,
} from "@/lib/auth-messages";
import { profileSchema, signInSchema } from "@/lib/schemas/auth";
import { toActionError } from "@/lib/db-errors";
import { createClient } from "@/lib/supabase/server";
import { redeemInvitation } from "@/server/invitations/redeem";
import type { FormState } from "@/lib/form-state";

/**
 * Returning sign-in (ARCHITECTURE.md section 4, step 5). Only an active member gets a link;
 * everyone else is told why, in the words D5 and the task specify.
 */
export async function requestSignIn(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = signInSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Enter a valid email address",
      fieldErrors: { email: [parsed.error.issues[0]?.message ?? "Invalid"] },
    };
  }
  const { email } = parsed.data;
  const supabase = await createClient();

  const { data: check, error } = await supabase.rpc("sign_in_check", {
    p_email: email,
  });
  if (error) {
    return {
      status: "error",
      message: "Something went wrong. Your input is kept; try again.",
    };
  }
  const refusal = messageForSignInCheck(check as SignInCheck);
  if (refusal) return { status: "error", message: refusal };

  const { error: otpError } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  });
  if (otpError) {
    return {
      status: "error",
      message: "We couldn't send the link just now. Try again in a minute.",
    };
  }
  return { status: "sent", message: SIGN_IN_SENT_MESSAGE };
}

/** First sign-in: confirm full name and preferred name (ARCHITECTURE.md section 4, step 4). */
export async function confirmProfile(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = profileSchema.safeParse({
    fullName: formData.get("fullName"),
    preferredName: formData.get("preferredName") ?? undefined,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      (fieldErrors[String(issue.path[0])] ??= []).push(issue.message);
    }
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your names.",
      fieldErrors,
    };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_profile", {
    p_full_name: parsed.data.fullName,
    p_preferred_name: parsed.data.preferredName ?? "",
  });
  if (error) return { status: "error", message: toActionError(error).message };
  redirect("/account");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}

/** Accepts an invitation link (ARCHITECTURE.md section 4, step 3) and starts the session. */
export async function acceptInvitation(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const outcome = token ? await redeemInvitation(token) : "invalid";
  // The invite page shows the reason when the link can't be used.
  redirect(
    outcome === "ok" ? "/welcome" : `/invite/${encodeURIComponent(token)}`,
  );
}
