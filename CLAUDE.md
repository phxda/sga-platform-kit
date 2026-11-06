# SGA Platform

Internal operating platform for the Johns Hopkins Student Government Association: initiatives, communications, contacts, follow-ups, dashboards and reports. The original spec is `plan/SPEC.md`. SGA's answers to open questions are `plan/DECISIONS.md`; where they differ from the spec, the decisions win.

## How this repo is built

The app is built task by task from `plan/TASKS.md`, in the order and with the status recorded in `plan/PROGRESS.md`.

- `/build` runs the orchestrator (`.claude/skills/build/SKILL.md`), which hands each task to a builder subagent.
- Builders (`.claude/agents/build-*.md`) each run on the model and effort the plan assigned. If you are a builder, follow your agent file.
- Do not build anything that isn't in a task, the spec, or the decisions.

## What to read

| Working on | Read (only the sections you need) |
|---|---|
| Any task | this file, `plan/DECISIONS.md`, `ARCHITECTURE.md` (exists after task 1.1; before that, `plan/ARCHITECTURE-BRIEF.md`) |
| Anything a user sees | `plan/DESIGN-BRIEF.md`, `DESIGN.md` (after 2.1), `src/styles/tokens.css` |
| Permissions | the access matrix in `ARCHITECTURE.md` |
| A requirement's exact wording | `plan/SPEC.md` |

## Stack

Next.js App Router, TypeScript strict, pnpm. Supabase (Postgres with RLS, Auth, Storage, pg_cron, pg_trgm). Tailwind with custom tokens, Radix primitives, TanStack Table, dnd-kit, visx. Zod. Resend + React Email. `@react-pdf/renderer`. Vitest, Playwright, pgTAP.

## Commands (available after task 0.2)

- `supabase start` — local database (needs Docker running)
- `pnpm dev` — app at http://localhost:3000
- `pnpm verify` — lint, typecheck, unit tests, database tests. Must pass before every commit.
- `pnpm test:e2e` — Playwright
- `pnpm test:seed` — runs both seeds twice against the local database, compares row counts, and asserts every dashboard metric has non-zero demo data (not part of `verify`, which needs an empty catalog)
- `pnpm db:reset` / `pnpm db:seed` / `pnpm db:seed:demo` / `pnpm db:types`

## Conventions

- Folders: `src/app` (routes), `src/components/ui` (design-system components), `src/components/<feature>`, `src/lib` (shared code, `permissions.ts`, Zod schemas in `src/lib/schemas`), `src/server/actions` (Server Actions), `src/server/queries` (reads), `supabase/migrations`, `supabase/tests` (pgTAP), `supabase/seed`, `docs/`.
- Database changes are new migration files. Never edit a migration that has been committed. Run `pnpm db:types` after migrations.
- Every table has RLS enabled with policies and pgTAP tests.
- Writes go through Server Actions validated by Zod. Reads run under the user's session. The service-role key is used only by the reminder job and invitation sending.
- UI uses `src/components/ui` and design tokens only: no raw hex colors, no library-default styling. Status is always shown with `StatusBadge` (glyph + label).
- Tests sit next to code as `*.test.ts(x)`; end-to-end tests in `e2e/`.
- Committees, exact names: Academic Affairs; Student Services; Civic Engagement; Internal Affairs; Health, Safety, and Sustainability; Committee on Student Organizations; Finance. Plus "Executive" as an affiliation and "Other" as an initiative category.
- Record IDs: `INI-` initiatives, `COM-` communications, `DEC-` decisions, `CON-` contacts, `DEP-` departments, `TSK-` tasks, `FIN-` finance requests.
- Git: work on the `build` branch. Commit messages start with `task <id>: `. Never push.
- Never deploy, never connect to a remote Supabase project, never commit secrets (`.env*` other than `.env.example`).
