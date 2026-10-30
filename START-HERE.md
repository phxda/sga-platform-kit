# Start here

This folder is a ready-to-run build kit. Put it in a new folder, open Claude Code there, type `/build`, and Claude Code builds the SGA platform task by task. It stops only when a person is needed.

## 1. Install once

- Node.js 20 or newer, and pnpm (`npm install -g pnpm`)
- Docker Desktop, running (the local database runs in it)
- Supabase CLI (`brew install supabase/tap/supabase`)
- git
- Claude Code, signed in with access to Opus, Sonnet and Haiku models

## 2. Set up the folder

Copy this kit's contents into an empty folder. Include the hidden `.claude` folder: in Finder press Cmd+Shift+. to show it, or unzip the kit and use the `sga-platform-kit` folder as is. Then from that folder:

```bash
git init && git add -A && git commit -m "chore: add build plan"
```

## 3. Run

```bash
claude
```

Then type `/build`.

In the Claude Code desktop app, start a new session and choose this folder itself (the one containing `START-HERE.md`), not a folder above it, then set the model picker to Sonnet. If `/build` isn't offered, the session isn't in this folder or the `.claude` folder is missing; start a new session after fixing either.

The main session runs on Sonnet (set in `.claude/settings.json`) and only coordinates. Each task goes to a builder subagent pinned to the model and effort the plan chose:

| Agent | Model, effort | Tasks |
|---|---|---|
| build-opus-xhigh | Opus, xhigh | 1.1, 1.3 |
| build-opus-high | Opus, high | 2.1, 3.1, 3.7, 4.1, 6.1, 6.2, 7.2, 10.3 |
| phase-reviewer | Opus, medium | 1.R, 3.R, 6.R, 7.R |
| build-sonnet-high | Sonnet, high | 3.6, 3.8, 3.9, 3.12, 4.2, 5.2, 6.3, 7.1, 10.2 |
| build-sonnet-medium | Sonnet, medium | 1.2, 1.4, 2.2, 2.3, 2.4, 3.3, 3.4, 3.5, 3.10, 3.11, 3.13, 5.1, 5.4, 6.4, 7.3, 8.1, 9.1, 10.1, 10.4 |
| build-sonnet-low | Sonnet, low | 3.2, 10.6 |
| build-haiku-medium | Haiku, medium | 0.2, 5.3 |
| build-haiku-low | Haiku, low | 1.5, 10.5 |

## 4. What stops the build

| When | What you do |
|---|---|
| Task 2.1 finishes (design prototypes) | Run `pnpm dev`, open `/prototypes/dashboard`, `/prototypes/initiative`, `/prototypes/quick-log`. Reply `/build approve 2.1`, or type your feedback. Phase 1 keeps building while you look. |
| Task 10.3 finishes (design QA) | Run the senator usability session in `docs/USABILITY-SESSION.md`, then approve or give feedback. |
| Task 10.6 finishes (launch prep) | Follow `docs/LAUNCH.md` with the shared SGA account. Builders never deploy. |
| A task is blocked | The message says what's needed (an install, a decision). Fix it and type `/build`. |

## 5. Useful commands

- `/build status` shows progress.
- `/build 3.7` runs one task.
- Closing Claude Code is safe. `plan/PROGRESS.md` records where things stand, and `/build` in a new session picks up from there.
- Each task is one commit starting `task <id>:`, and each phase is tagged `phase-<n>-done`, so any task can be inspected or reverted on its own.

## Permissions

`.claude/settings.json` lets the build edit files and run pnpm, Supabase CLI, and local git commands without asking. It blocks `git push`, connecting to remote Supabase projects, and Vercel. Anything else asks first. To avoid prompts entirely, run Claude Code in auto mode.

## What's in the kit

| Path | Purpose |
|---|---|
| `CLAUDE.md` | Project conventions, loaded automatically by Claude Code |
| `plan/SPEC.md` | SGA's original spec |
| `plan/DECISIONS.md` | SGA's answers to the open questions; overrides the spec where they differ |
| `plan/ARCHITECTURE-BRIEF.md` | Stack, data model, access matrix, metric definitions, diagrams |
| `plan/DESIGN-BRIEF.md` | Frontend direction |
| `plan/TASKS.md` | Every task: agent, dependencies, gate, what to build, done-when |
| `plan/PROGRESS.md` | Build state; updated by the orchestrator |
| `.claude/skills/build/SKILL.md` | The `/build` orchestrator |
| `.claude/agents/` | Builder and reviewer subagents, one per model and effort |
| `.claude/settings.json` | Default model and permissions |
