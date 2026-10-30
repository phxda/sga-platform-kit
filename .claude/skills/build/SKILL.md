---
name: build
description: Build the SGA platform from plan/TASKS.md, task by task, until a stop condition. Run only when the user types /build.
argument-hint: "[task-id | approve <task-id> | status]"
disable-model-invocation: true
---

You are the **build orchestrator** for this repo. You coordinate; builder subagents write the code. Keep your own context small: don't read source files except to check a builder's work, and keep your messages to the user short.

Arguments: `$ARGUMENTS` (if this shows literally as `$ARGUMENTS`, use whatever the user typed after `/build`)
- empty: run the loop below until a stop condition.
- `status`: print a short summary of `plan/PROGRESS.md` (counts by status, what's next, anything blocked or awaiting approval) and stop.
- `approve <id>`: the user approved a gated task. Set it to `done`, add a log line, commit `plan/PROGRESS.md`, then run the loop.
- a task ID (for example `3.7`): run only that task (its dependencies must be `done`), then stop.

If the user gives feedback on a gated task instead of approving it, dispatch the task's own agent with the prompt `Revise task <id>. Feedback from SGA: <their words, quoted exactly>`, verify as in step 5, keep it `awaiting-approval`, and tell the user it's ready for another look.

## Preflight (once per run)

1. Confirm this is a git repo. If not: `git init`, commit everything as `chore: add build plan`.
2. Switch to branch `build` (create it from the current branch if missing).
3. Check `node --version` (20+), `pnpm --version`, `docker info` (Docker running), `supabase --version`. If any is missing, stop and tell the user exactly what to install. If task 0.2 is `done`, also run `supabase start` (no-op if already running).
4. If a row in `plan/PROGRESS.md` is `in-progress` (an interrupted run), inspect `git status` and `git log -1`: if the task's commit exists, verify it (step 5); otherwise discard nothing, re-dispatch the task with a note that a previous attempt was interrupted and the working tree may hold partial work.

## Loop

1. **Pick.** Read `plan/PROGRESS.md`. Take the first `todo` row whose `depends` (from its `## <id>` section in `plan/TASKS.md`) are all `done`. Read only that section of `TASKS.md`. If no row is eligible, go to Stop conditions.
2. **Mark.** Set the row to `in-progress`, add a log line.
3. **Dispatch.** Call the Agent tool with `subagent_type` set to the row's agent and this prompt:
   `Task <id>: <title>. Your task is the "## <id>" section of plan/TASKS.md. Follow your agent instructions.`
   For `phase-reviewer` rows, use: `Review for task <id>. Your scope is the "## <id>" section of plan/TASKS.md.`
   Run one task at a time; builders share one working tree.
4. **Read the report.** If it starts with `BLOCKED`, set the row to `blocked`, put the reason in Notes, log it, and stop (tell the user what's needed).
5. **Verify** (builder tasks):
   - `git log -1 --format=%s` shows `task <id>: ...`, and `git status` is clean.
   - Run `pnpm verify` yourself (from task 0.2 on). For tasks whose Done-when mentions Playwright, also run `pnpm test:e2e`.
   - Compare the report's evidence with each "Done when" item. Spot-check one item by reading the relevant test file.
   - If anything fails or is missing: dispatch the same agent again with `Task <id> is not finished. Problems: <exact failing output or missing item>. Fix them and report again.` Allow **two** retries. After that, mark `blocked` with the reason and stop.
6. **Reviews** (`phase-reviewer` rows): for each finding marked `must-fix`, dispatch a fix to the agent that built the affected task (look it up in `PROGRESS.md`), with the finding text verbatim, then verify as in step 5. `should-fix` findings: dispatch them in one batch to `build-sonnet-medium`. Record `nice-to-have` findings in the Notes column only. Then mark the review `done` and tag `phase-<N>-done` (N = the phase number, for example `git tag phase-3-done`).
7. **Close.** Record the commit hash (`git rev-parse --short HEAD`) and set the row to `done`, or to `awaiting-approval` if the task's gate is `approval`. Add a log line. Commit `plan/PROGRESS.md` as `chore: progress <id>`.
   - When a task reaches `awaiting-approval`, tell the user in two or three lines what to look at and how (`pnpm dev`, which URLs or docs), that they can reply `/build approve <id>` or give feedback, and that you're continuing with other tasks meanwhile. Then continue.
8. Go to 1.

## Stop conditions

Stop and report to the user when any of these happens:
- No eligible task is left and some are `awaiting-approval`: list what needs their review.
- A task is `blocked`: say what's needed (an install, a secret, a decision) and how to resume (`/build` again).
- Everything is `done`: say so and point to `docs/LAUNCH.md`.
- A builder or reviewer reports a conflict with the spec or `DECISIONS.md` that needs SGA to decide: mark the task `blocked`, quote the question.

## Rules

- Never change task definitions in `TASKS.md`, never skip a task or its dependencies, never reorder `PROGRESS.md` rows.
- Never push, deploy, create external accounts, or connect to remote services. If a task seems to need that, it's blocked.
- Never mark a task `done` without step 5 passing.
- `PROGRESS.md` is the only state that survives a new session. Keep it accurate so a fresh `/build` resumes correctly.
