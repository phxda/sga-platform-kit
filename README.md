# SGA Platform

Internal operating platform for the Johns Hopkins Student Government Association. The product spec is `plan/SPEC.md`, SGA's decisions are in `plan/DECISIONS.md`, and conventions are in `CLAUDE.md`.

## Set up from a fresh clone

Requirements: Node.js 20 or newer, pnpm, Docker Desktop (running), and the Supabase CLI.

```bash
pnpm install
supabase start          # local Postgres, Auth and Storage in Docker
pnpm env:local          # writes the local Supabase keys to .env.local
pnpm dev                # http://localhost:3000
```

`pnpm dev` also refreshes `.env.local`. If Supabase is not running, it warns and still starts the app.

## Commands

| Command             | What it does                                                                   |
| ------------------- | ------------------------------------------------------------------------------ |
| `pnpm dev`          | Runs the app at http://localhost:3000                                          |
| `pnpm verify`       | Lint, typecheck, unit tests and database (pgTAP) tests. Needs `supabase start` |
| `pnpm test:e2e`     | Playwright end-to-end tests (run `pnpm exec playwright install chromium` once) |
| `pnpm db:reset`     | Rebuilds the local database from migrations and `supabase/seed/seed.sql`       |
| `pnpm db:seed`      | Reloads `supabase/seed/seed.sql` without a reset                               |
| `pnpm db:seed:demo` | Loads demo data from `supabase/seed/demo.sql` (never automatic)                |
| `pnpm db:types`     | Regenerates `src/lib/database.types.ts` from the local database                |

## Layout

- `src/app` routes, `src/components/ui` design-system components, `src/components/<feature>` feature components
- `src/lib` shared code and Zod schemas (`src/lib/schemas`)
- `src/server/actions` Server Actions (writes), `src/server/queries` reads
- `supabase/migrations`, `supabase/tests` (pgTAP), `supabase/seed`
- `e2e` Playwright tests, `docs` project documentation

## Configuration

Every variable is listed in `.env.example`. Secrets live only in `.env.local` or the hosting environment, never in git.
