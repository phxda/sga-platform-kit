import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { notificationEmail } from "@/server/email/notification-email";
import { sendEmail } from "@/server/email/send";

export type EmailRun = {
  claimed: number;
  /** Delivered and recorded (or marked sent so it is never sent again). */
  sent: number;
  failed: number;
  /** Delivered, but neither the sent marker nor the result could be stored. */
  recordFailed: number;
};

const ATTEMPTS = 3;

/** Runs a database write up to ATTEMPTS times; true when it succeeded. Never throws. */
async function persist(
  write: () => PromiseLike<{ error: { message: string } | null }>,
  retryDelayMs: number,
): Promise<boolean> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const { error } = await write();
      if (!error) return true;
      console.error(
        `email job: database write failed (attempt ${attempt}): ${error.message}`,
      );
    } catch (cause) {
      console.error(
        `email job: database write threw (attempt ${attempt})`,
        cause,
      );
    }
    if (attempt < ATTEMPTS)
      await new Promise((r) => setTimeout(r, retryDelayMs * attempt));
  }
  return false;
}

/**
 * Delivers pending notification emails (ARCHITECTURE.md section 9). `claim_pending_emails`
 * hands each row to one caller, and the outcome is stored in two steps: `mark_email_sent` right
 * after the provider accepts the message (so a row that was sent is never claimed again, even
 * if the final write is lost; the next claim finishes it), then `record_email_result`. Both
 * writes are retried. A write that still fails is logged and counted as `recordFailed`; the
 * message is never re-sent because of it. A failed send is recorded and not retried
 * automatically. Runs with the service role; called only by /api/jobs/email.
 */
export async function deliverPendingEmails(
  limit = 25,
  options: { retryDelayMs?: number } = {},
): Promise<EmailRun> {
  const retryDelayMs = options.retryDelayMs ?? 200;
  const supabase = createAdminClient();
  const { data: batch, error } = await supabase.rpc("claim_pending_emails", {
    p_limit: limit,
  });
  if (error) throw error;
  if (!batch || batch.length === 0)
    return { claimed: 0, sent: 0, failed: 0, recordFailed: 0 };

  const { data: logoPath } = await supabase.rpc("public_branding");
  const logoUrl = logoPath
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/branding/${logoPath}`
    : null;
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";

  let sent = 0;
  let failed = 0;
  let recordFailed = 0;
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
    } catch (cause) {
      const recorded = await persist(
        () =>
          supabase.rpc("record_email_result", {
            p_id: row.id,
            p_sent: false,
            p_error: cause instanceof Error ? cause.message : String(cause),
          }),
        retryDelayMs,
      );
      failed += 1;
      if (!recorded) recordFailed += 1;
      continue;
    }

    // The message is out. Store that first, then the final status.
    const marked = await persist(
      () => supabase.rpc("mark_email_sent", { p_id: row.id }),
      retryDelayMs,
    );
    const recorded = await persist(
      () => supabase.rpc("record_email_result", { p_id: row.id, p_sent: true }),
      retryDelayMs,
    );
    if (recorded || marked) {
      sent += 1;
      if (!recorded) {
        console.error(
          `email job: ${row.id} was sent; the next claim will finish recording it`,
        );
      }
    } else {
      recordFailed += 1;
      console.error(
        `email job: ${row.id} was sent but could not be recorded; it may be sent again`,
      );
    }
  }
  return { claimed: batch.length, sent, failed, recordFailed };
}
