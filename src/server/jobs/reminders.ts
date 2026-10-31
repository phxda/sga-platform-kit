import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { deliverPendingEmails, type EmailRun } from "@/server/jobs/email";

export type ReminderRun = {
  today: string;
  reminders: number;
  escalations: number;
  due_soon: number;
  emails: EmailRun;
};

// A day's reminders are a few dozen emails at most; this bounds a runaway.
const MAX_EMAIL_BATCHES = 10;

/**
 * The daily job (ARCHITECTURE.md section 9): `run_reminders` flags overdue updates and
 * tasks, reminds owners once per overdue period and escalates, all inside the database
 * (idempotent: a second run the same day creates nothing). Then the emails it queued go out
 * straight away rather than waiting for the five-minute email job. Service role only; called
 * by /api/jobs/reminders.
 */
export async function runDailyReminders(now?: Date): Promise<ReminderRun> {
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("run_reminders", {
    p_now: (now ?? new Date()).toISOString(),
  });
  if (error) throw error;
  const counts = data as {
    today: string;
    reminders: number;
    escalations: number;
    due_soon: number;
  };

  const emails: EmailRun = { claimed: 0, sent: 0, failed: 0, recordFailed: 0 };
  for (let batch = 0; batch < MAX_EMAIL_BATCHES; batch += 1) {
    const run = await deliverPendingEmails(50);
    emails.claimed += run.claimed;
    emails.sent += run.sent;
    emails.failed += run.failed;
    emails.recordFailed += run.recordFailed;
    if (run.claimed < 50) break;
  }
  return { ...counts, emails };
}
