# Launch guide

For a person using the shared SGA account (D9). Do the steps in order. Nothing here is done by the build; no account, project or deployment exists until you create it.

## 0. What you need

- The shared SGA login for Supabase, Vercel and Resend, and a domain SGA controls (for email).
- This repository on your computer with Node, pnpm and the Supabase CLI installed.
- An Anthropic API key, only if you want screenshot and PDF autofill (step 6).

## 1. Create the projects

1. **Supabase:** create a new project (pick a strong database password and save it in SGA's password manager). Note the project URL, the anon key and the service-role key (Project Settings > API). The service-role key is secret: it goes only into Vercel's environment variables. Note the project's **region** too (Project Settings > General): it can't be changed later.
2. **Vercel:** import the repository as a new project (Next.js preset, the `main` branch).
3. **Put both in the same region.** Every page asks Supabase several questions, so distance is the biggest cause of slow pages. In Vercel, Settings > Functions > Function Region, choose the one that matches Supabase, then redeploy:

   | Supabase region       | Vercel function region             |
   | --------------------- | ---------------------------------- |
   | East US (`us-east-1`) | Washington, D.C. (`iad1`, default) |
   | East US (`us-east-2`) | Cleveland (`cle1`)                 |
   | West US (`us-west-1`) | San Francisco (`sfo1`)             |
   | West US (`us-west-2`) | Portland (`pdx1`)                  |

   For a new Supabase project, choose `us-east-1`: it is closest to Baltimore and matches Vercel's default.

4. **Check the signing key.** Supabase > Project Settings > JWT Keys: the current key should be **ECC (P-256)**. The app then checks sign-ins itself instead of asking Supabase on every request. With a legacy shared secret everything still works, but more slowly.

## 2. Apply migrations and the production seed

```sh
supabase link --project-ref YOUR-PROJECT-REF
supabase db push
```

Then run the contents of `supabase/seed/seed.sql` in the Supabase SQL editor. This is the production seed: committees, positions, settings and other reference data. It is safe to run twice.

**Never run `supabase/seed/demo.sql` or `pnpm db:seed:demo` against the hosted project.** The demo seed is not part of any production path: `supabase/config.toml` seeds only `seed.sql`, nothing in Vercel calls it, and `pnpm db:seed:demo` only talks to the local Docker container.

## 3. Sign-in settings in hosted Supabase

1. **Authentication > Providers > Email:** turn **Allow new users to sign up** OFF (accounts are invite only, D5). Keep the email provider on.
2. **Authentication > URL Configuration:** set **Site URL** to your production URL (for example `https://YOUR-APP.vercel.app`) and add it to the redirect list.
3. **Authentication > Email Templates > Magic Link:** paste the contents of `supabase/templates/magic_link.html`. The link must point at `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=magiclink`. Set the subject to "Sign in to the SGA Platform".
4. **Authentication > SMTP Settings:** use Resend's SMTP details (step 5) so sign-in emails come from the SGA domain.

## 4. Environment variables (Vercel > Settings > Environment Variables, Production)

| Name                            | Value                                            |
| ------------------------------- | ------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`      | Project URL                                      |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key                                         |
| `SUPABASE_SERVICE_ROLE_KEY`     | service-role key (secret)                        |
| `APP_URL`                       | the production URL, no trailing slash            |
| `APP_ENV`                       | `production`                                     |
| `RESEND_API_KEY`                | from step 5                                      |
| `EMAIL_FROM`                    | for example `SGA Platform <noreply@your-domain>` |
| `CRON_SECRET`                   | a long random string (`openssl rand -hex 32`)    |
| `ANTHROPIC_API_KEY`             | optional, step 6                                 |
| `AUTOFILL_MONTHLY_LIMIT`        | optional, default 1000                           |
| `MINUTES_MODEL`                 | optional, default `claude-sonnet-5-5`            |

Always set `APP_ENV=production`. The developer pages (`/dev/*`, `/prototypes`) and the demo sign-in shortcut work only when `APP_ENV` is `local`. Then deploy.

## 5. Verify the Resend domain

1. In Resend, add your domain and create the DNS records it shows (SPF, DKIM, return path) at your domain host.
2. Wait until Resend shows the domain as **Verified**. Until then, invitations and reminders will not reach other people.
3. Create an API key and put it in `RESEND_API_KEY`. Use the same domain in `EMAIL_FROM` and in Supabase's SMTP settings (step 3).

## 6. Autofill (optional)

Autofill reads screenshots and PDFs with the Anthropic API. Set `ANTHROPIC_API_KEY` to turn it on; leave it unset and it stays off. `AUTOFILL_MONTHLY_LIMIT` caps uses per month (default 1000); Leadership can change the limit in Settings. Live autofill accuracy has not been tested against real screenshots: try a few of SGA's real ones and check each filled field before relying on it.

### Meeting minutes (optional)

Committees can upload meeting minutes and get suggested tasks and initiatives. Minutes use the same `ANTHROPIC_API_KEY`, the same on/off switch and the same monthly limit as autofill; Settings > Autofill has a separate switch, **Meeting minutes processing is on**, to turn off minutes alone. `MINUTES_MODEL` picks the model (default `claude-sonnet-5-5`; see the table in step 4).

**Privacy:** the text of uploaded minutes is sent to the Anthropic API when processed. Tell committee chairs this before they upload anything sensitive. In the platform, only the uploader, the committee's members and Leadership can read minutes or their files. Try a few real sets of minutes and check each suggestion before relying on it.

## 7. Schedule the jobs

Two jobs run on a schedule. `pg_cron` calls them through `pg_net`; each route checks `Authorization: Bearer <CRON_SECRET>` and answers 401 otherwise.

| Route                      | Schedule         | What it does                                                                                                   |
| -------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------- |
| `POST /api/jobs/reminders` | daily, 13:00 UTC | Runs `run_reminders(now())`: overdue reminders, escalation, due-soon notices. Then delivers the queued emails. |
| `POST /api/jobs/email`     | every 5 minutes  | Delivers pending notification emails.                                                                          |

Both are safe to run more than once. In the Supabase SQL editor (Vault holds the URL and secret; the secret must equal Vercel's `CRON_SECRET`):

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://YOUR-APP.vercel.app', 'app_url');
select vault.create_secret('THE-SAME-VALUE-AS-CRON_SECRET', 'cron_secret');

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

Check after the first run: `select * from cron.job_run_details order by start_time desc limit 5;` and `select * from net._http_response order by created desc limit 5;` should show status 200. Reminder rules (days, escalation) are changed in Settings > Reminders; nothing is redeployed. Details: `docs/scheduled-jobs.md`.

## 8. Daily backups and a restore test

1. Turn on daily backups: Supabase > Database > Backups. Daily backups come with paid plans (Pro); on the free plan there are none, so use the second option too.
2. Also keep an independent copy: each week (and before each term change) a Leadership member downloads **Settings > Overview**, **Download end-of-term export** and stores the ZIP in SGA's shared drive. See `docs/exports.md`.
3. **Restore test (do it once before launch, and again each term):**
   - Restore the latest Supabase backup into a new scratch project (or use point-in-time restore), sign in there, and confirm a known initiative and its documents open.
   - Separately, load a term export into a blank local database: `node scripts/import-term-export.mjs export.zip --db <blank database>` (see `docs/exports.md`). Members return as "invited"; documents' files stay in the ZIP for a person to upload again.
   - Delete the scratch project afterwards. Write the date and result in SGA's notes.

## 9. First Leadership invitations

Invitations need a Leadership member to send them, so the first one is created once in the SQL editor with `supabase/bootstrap/first-leader.sql`:

1. Paste the whole file into one SQL editor tab and run it (it defines a temporary function; nothing changes yet).
2. In the same tab, run `select pg_temp.bootstrap_first_leader('president@jhu.edu', 'Full Name');`
3. It returns a path like `/invite/AbC...`. Open `APP_URL` plus that path while signed out and accept. The link works once. It refuses to run if a Leadership member already exists.
4. The President signs in, confirms their name, then uses **Settings > Members**, **Invite someone**, to invite the other four Leadership positions first (Vice President, Secretary and the rest, see `docs/ADMIN-HANDBOOK.md`), then senators and officers with their positions, committees and class years.

## 10. Smoke test after deploy

- `/sign-in` loads; a made-up email is refused and does not receive an email; `/dev/sign-in` does not work (a signed-out visitor is sent to sign-in, a signed-in member gets 404).
- The President receives a magic-link email from the SGA domain and can sign in.
- Settings shows Leadership-only items; a Senator account does not see them.
- Wait for the first scheduled run and check step 7's queries.

## Known gaps to recheck

- **Page render time at scale was not measured.** `docs/performance.md` measured the database and API at 5x demo data, not the Next.js page render. After launch, recheck the dashboard, lists and search on the production build with real data.
- **Live autofill accuracy is untested** (step 6).
- **Live minutes accuracy is untested** (step 6). Check every suggestion against the minutes before accepting it.
- Verified in the build: `pnpm build` passes; with `APP_ENV=production` or `preview`, `/dev/sign-in`, `/dev/components` and `/prototypes` redirect signed-out visitors to `/sign-in`, and the handlers themselves answer 404 unless `APP_ENV` is `local` (unit tests in `src/app/dev`). `/api/jobs/reminders` answers 401 without the bearer secret.
