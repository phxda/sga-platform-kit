"use server";

import { revalidatePath } from "next/cache";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { toActionError } from "@/lib/db-errors";
import { devSignInAllowed } from "@/lib/demo";
import {
  inviteMemberSchema,
  invitationIdSchema,
  memberStatusChangeSchema,
} from "@/lib/schemas/invitation";
import { createClient } from "@/lib/supabase/server";
import { deliverInvitation } from "@/server/invitations/deliver";
import { generateToken, hashToken } from "@/server/invitations/token";

const MEMBERS_PATH = "/settings/members";

export type InviteResult = {
  invitationId: string;
  email: string;
  emailSent: boolean;
  /** The invite link, returned only when APP_ENV is "local" so a developer can open it. */
  devLink?: string;
};

function invalid(error: {
  issues: { path: PropertyKey[]; message: string }[];
}): ActionResult<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  const first = error.issues[0]?.message ?? "Check the form and try again.";
  return fail("invalid", first, fieldErrors);
}

export async function inviteMember(
  input: unknown,
): Promise<ActionResult<InviteResult>> {
  const parsed = inviteMemberSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { email, fullName, positions } = parsed.data;

  const supabase = await createClient();
  const token = generateToken();
  const { data, error } = await supabase
    .rpc("invite_member", {
      p_email: email,
      p_full_name: fullName ?? "",
      p_positions: positions.map((p) => ({
        positionId: p.positionId,
        committeeId: p.committeeId ?? null,
        classYear: p.classYear ?? null,
      })),
      p_token_hash: hashToken(token),
    })
    .single();
  if (error) return { ok: false, error: toActionError(error) };

  const delivery = await deliverInvitation(supabase, {
    memberId: data.member_id,
    email,
    token,
    expiresAt: data.expires_at,
  });
  revalidatePath(MEMBERS_PATH);
  return ok({
    invitationId: data.invitation_id,
    email,
    emailSent: delivery.emailSent,
    devLink: devSignInAllowed(process.env) ? delivery.link : undefined,
  });
}

export async function resendInvitation(
  input: unknown,
): Promise<ActionResult<InviteResult>> {
  const parsed = invitationIdSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const token = generateToken();
  const { data, error } = await supabase
    .rpc("resend_invitation", {
      p_invitation_id: parsed.data.invitationId,
      p_token_hash: hashToken(token),
    })
    .single();
  if (error) return { ok: false, error: toActionError(error) };

  const { data: invitation } = await supabase
    .from("invitations")
    .select("member_id")
    .eq("id", data.invitation_id)
    .single();
  if (!invitation) return fail("not_found", "That invitation wasn't found.");

  const delivery = await deliverInvitation(supabase, {
    memberId: invitation.member_id,
    email: data.email,
    token,
    expiresAt: data.expires_at,
  });
  revalidatePath(MEMBERS_PATH);
  return ok({
    invitationId: data.invitation_id,
    email: data.email,
    emailSent: delivery.emailSent,
    devLink: devSignInAllowed(process.env) ? delivery.link : undefined,
  });
}

export async function revokeInvitation(
  input: unknown,
): Promise<ActionResult<{ invitationId: string }>> {
  const parsed = invitationIdSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_invitation", {
    p_invitation_id: parsed.data.invitationId,
  });
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath(MEMBERS_PATH);
  return ok({ invitationId: parsed.data.invitationId });
}

/** Deactivate or reactivate a member. Their records and authorship are untouched. */
export async function setMemberStatus(
  input: unknown,
): Promise<ActionResult<{ memberId: string }>> {
  const parsed = memberStatusChangeSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_member_status", {
    p_member_id: parsed.data.memberId,
    p_status: parsed.data.status,
  });
  if (error) return { ok: false, error: toActionError(error) };
  revalidatePath(MEMBERS_PATH);
  return ok({ memberId: parsed.data.memberId });
}
