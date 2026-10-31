import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { notificationEmail } from "@/server/email/notification-email";
import { sendEmail } from "@/server/email/send";

export type EmailRun = { claimed: number; sent: number; failed: number };

/**
 * Delivers pending notification emails (ARCHITECTURE.md section 9). `claim_pending_emails`
 * hands each row to one caller, and `record_email_result` stores the outcome, so a notification
 * is emailed once even if the job overlaps itself. A failure is recorded and not retried
 * automatically. Runs with the service role; called only by /api/jobs/email.
 */
export async function deliverPendingEmails(limit = 25): Promise<EmailRun> {
  const supabase = createAdminClient();
  const { data: batch, error } = await supabase.rpc("claim_pending_emails", {
    p_limit: limit,
  });
  if (error) throw error;
  if (!batch || batch.length === 0) return { claimed: 0, sent: 0, failed: 0 };

  const { data: logoPath } = await supabase.rpc("public_branding");
  const logoUrl = logoPath
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/branding/${logoPath}`
    : null;
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";

  let sent = 0;
  let failed = 0;
  for (const row of batch) {
    try {
      await sendEmail(
        notificationEmail({
          to: row.recipient_email,
          recipientName: row.recipient_name,
          title: row.title,
          body: row.body,
          url: row.url,
          createdAt: row.created_at,
          appUrl,
          logoUrl,
        }),
      );
      await supabase.rpc("record_email_result", { p_id: row.id, p_sent: true });
      sent += 1;
    } catch (cause) {
      failed += 1;
      await supabase.rpc("record_email_result", {
        p_id: row.id,
        p_sent: false,
        p_error: cause instanceof Error ? cause.message : String(cause),
      });
    }
  }
  return { claimed: batch.length, sent, failed };
}
