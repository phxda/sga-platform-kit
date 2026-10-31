# Scheduled jobs

Two jobs run on a schedule. In production `pg_cron` calls them through `pg_net`; each is an app route that checks `Authorization: Bearer <CRON_SECRET>` (ARCHITECTURE.md section 9). Task 10.6 folds the setup below into `docs/LAUNCH.md`.

| Route                      | Schedule         | What it does                                                                                                              |
| -------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/jobs/reminders` | daily, 13:00 UTC | Runs `run_reminders(now())`: overdue reminders, escalation, due-soon notices (task 5.2). Then delivers the queued emails. |
| `POST /api/jobs/email`     | every 5 minutes  | Delivers pending notification emails (task 5.1).                                                                          |

Both are safe to run more than once: reminders are keyed by overdue period in `reminder_log`, and emails are claimed once.

## Production setup (hosted Supabase, a person runs this once)

Never apply this to the local database: it points at the hosted app URL. Locally the routes are called by hand or by the end-to-end tests.

1. In Vercel, set `CRON_SECRET` (a long random string) and `APP_URL`.
2. In the Supabase SQL editor, keep the URL and secret in Vault, then schedule the calls:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://YOUR-APP.vercel.app', 'app_url');
select vault.create_secret('THE-SAME-VALUE-AS-CRON_SECRET', 'cron_secret');

-- Morning in Baltimore (13:00 UTC is 8-9 a.m.).
select cron.schedule(
  'sga-reminders',
  '0 13 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url') || '/api/jobs/reminders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 55000
  );
  $$
);

select cron.schedule(
  'sga-email',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url') || '/api/jobs/email',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 55000
  );
  $$
);
```

3. Check it: `select * from cron.job_run_details order by start_time desc limit 5;` and `select * from net._http_response order by created desc limit 5;` should show status 200 after the first run.

To change the reminder rules (days before an update is overdue, escalation delay, who is escalated to), use Settings > Reminders. The next run reads the new values; nothing is redeployed.

## Running it by hand

```sh
curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/jobs/reminders
```

returns `{ today, reminders, escalations, due_soon, emails }`: what this run newly sent. A second call the same day returns zeros.
