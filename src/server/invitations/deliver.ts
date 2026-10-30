import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { invitationEmail } from "@/server/email/invitation-email";
import { sendEmail } from "@/server/email/send";
import { inviteUrl } from "./token";

type Client = SupabaseClient<Database>;

/** "Committee Chair, Student Services" or "Class of 2027 Senator" for a member's open assignments. */
export async function positionLabelsFor(
  supabase: Client,
  memberId: string,
): Promise<string[]> {
  const { data } = await supabase
    .from("member_positions")
    .select("class_year, positions(name), committees(name)")
    .eq("member_id", memberId)
    .is("ended_at", null);
  return (data ?? []).map((row) => {
    const name = (row.positions?.name ?? "").replace(
      "YYYY",
      String(row.class_year ?? ""),
    );
    return row.committees?.name ? `${name}, ${row.committees.name}` : name;
  });
}

async function logoUrl(supabase: Client): Promise<string | null> {
  const { data } = await supabase.rpc("public_branding");
  if (!data) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/branding/${data}`;
}

/** Emails an invitation link. Returns false (and logs) when the email could not be sent. */
export async function deliverInvitation(
  supabase: Client,
  input: {
    memberId: string;
    email: string;
    token: string;
    expiresAt: string;
  },
): Promise<{ emailSent: boolean; link: string }> {
  const link = inviteUrl(
    process.env.APP_URL ?? "http://localhost:3000",
    input.token,
  );
  try {
    const [labels, inviter, logo] = await Promise.all([
      positionLabelsFor(supabase, input.memberId),
      supabase
        .from("members")
        .select("display_name")
        .eq("user_id", (await supabase.auth.getUser()).data.user?.id ?? "")
        .maybeSingle(),
      logoUrl(supabase),
    ]);
    await sendEmail(
      invitationEmail({
        to: input.email,
        inviterName: inviter.data?.display_name ?? null,
        link,
        expiresAt: new Date(input.expiresAt),
        positionLabels: labels,
        logoUrl: logo,
      }),
    );
    return { emailSent: true, link };
  } catch (error) {
    console.error("[invitation] email failed", error);
    return { emailSent: false, link };
  }
}
