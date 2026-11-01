# SGA Platform: handoff to the next administration

This is for the officers taking over the platform. Read `docs/ADMIN-HANDBOOK.md` for day-to-day tasks.

## Accounts and ownership

SGA uses a shared, SGA-owned email account to own the Vercel (hosting), Supabase (database, sign-in and storage)
and Resend (email sending) accounts. Owning them with a shared account means the platform survives turnover. Do not
move these accounts into a personal login. Keep the shared account's password in SGA's password manager, and give
the incoming officers access to it, not the password in chat or email.

The platform's own sign-in works through invitations and magic links, so the people in the platform need no outside account.

## Before you change hands

1. Run the end-of-term export (**Settings and Administration**, **Download end-of-term export**) and keep the ZIP.
2. Confirm the scheduled jobs still run: reminders daily, email every five minutes. See `docs/scheduled-jobs.md`.
   The check is the `cron.job_run_details` and `net._http_response` tables in the Supabase SQL editor.
3. Make sure the incoming Leadership positions have accounts before the outgoing ones deactivate.

## Taking over

1. Sign in with the shared account and check the Vercel project and Supabase project are in the SGA account.
2. Invite the new Leadership under **Settings > Members**, with their positions. Make sure the incoming
   administrators have accounts before the outgoing ones are deactivated, so there is always an administrator.
3. Check **Settings > Reminders** (overdue days, escalation delay and recipients) and **Settings > Branding**.
4. Check **Settings > Autofill**. It is off unless turned on. Confirm the Anthropic spend limit is set in the Anthropic Console.

## Starting a new term

The steps are in the **Starting a new term** section of `docs/ADMIN-HANDBOOK.md`. In short: export, archive old
positions, deactivate people who left, invite the new people. Nothing is deleted.

## Restoring an old export

To rebuild a database from an end-of-term ZIP, use the command in `docs/exports.md`. It loads the CSVs into a blank
database and returns members as invited. They need new invitations, and documents need to be uploaded again.

## Things to keep out of chat and email

- The Supabase service key, the Resend key and the Anthropic API key.
- The `CRON_SECRET` value used by the scheduled jobs.
- Exported files, which contain contact details.
