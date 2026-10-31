// Checks the two "Done when" items of task 1.5 against the local database:
//   1. both seeds run twice in a row without errors or duplicates (row counts of every public
//      table are identical after the first and the second run);
//   2. every metric in the metric table of the architecture brief has non-zero demo data.
// Needs Docker and `supabase start`. It loads the seeds into the local database (they are
// idempotent), so it is not part of `pnpm verify`, which runs against an empty catalog.
// Run: pnpm test:seed
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const container =
  process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_sga-platform-kit";

function psql(sql, { quiet = true } = {}) {
  return execFileSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-X",
      "-A",
      "-t",
      "-F",
      "|",
      ...(quiet ? ["-q"] : []),
    ],
    { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
  );
}

function runSeeds() {
  psql(readFileSync("supabase/seed/seed.sql", "utf8"));
  psql(readFileSync("supabase/seed/demo.sql", "utf8"));
}

function rowCounts() {
  const tables = psql(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1",
  )
    .trim()
    .split("\n")
    .filter(Boolean);
  const sql = tables
    .map((t) => `select '${t}', count(*) from public.${t}`)
    .join(" union all ");
  return Object.fromEntries(
    psql(sql)
      .trim()
      .split("\n")
      .map((line) => {
        const [name, n] = line.split("|");
        return [name, Number(n)];
      }),
  );
}

const failures = [];

runSeeds();
const first = rowCounts();
runSeeds();
const second = rowCounts();

for (const table of Object.keys(first)) {
  if (first[table] !== second[table]) {
    failures.push(
      `duplicates: ${table} has ${first[table]} rows after run 1, ${second[table]} after run 2`,
    );
  }
}
console.log(`Seeds ran twice; ${Object.keys(first).length} tables compared.`);

// Metric definitions from plan/ARCHITECTURE-BRIEF.md, evaluated for the term containing today.
const metrics = psql(`
with period as (
  select starts_on, ends_on from public.terms where current_date between starts_on and ends_on limit 1
), kinds as (
  select i.*, s.kind from public.initiatives i join public.initiative_statuses s on s.id = i.status_id
), cfg as (select overdue_update_days, due_soon_days from public.settings)
select 'period exists', (select count(*) from period)
union all select 'Total initiatives in period', count(*) from kinds, period
  where kinds.created_at::date <= period.ends_on and (kinds.closed_at is null or kinds.closed_at::date >= period.starts_on)
union all select 'In progress', count(*) from kinds where kind in ('active', 'attention')
union all select 'Completed (closed in period)', count(*) from kinds, period
  where kind = 'done' and closed_at::date between period.starts_on and period.ends_on
union all select 'Roadblocks: open blockers flagged for Leadership', count(*) from public.blockers
  where resolved_at is null and needs_leadership_attention
union all select 'Roadblocks: initiatives at kind attention', count(*) from kinds where kind = 'attention'
union all select 'Overdue updates', count(*) from kinds, cfg
  where kind not in ('done', 'discontinued') and last_update_at < now() - make_interval(days => cfg.overdue_update_days)
union all select 'Active communications', count(*) from public.communications c
  join public.communication_statuses s on s.id = c.status_id where s.kind <> 'closed'
union all select 'Pending departmental responses', count(*) from public.communications c
  join public.communication_statuses s on s.id = c.status_id where s.kind = 'awaiting_response'
union all select 'Overdue follow-ups', count(*) from public.tasks where status = 'open' and due_date < current_date
union all select 'Follow-ups due soon (next 7 days)', count(*) from public.tasks
  where status = 'open' and due_date between current_date and current_date + 7
union all select 'Average time to close (days, rounded up)', coalesce(ceil(avg(closed_at::date - coalesce(start_date, created_at::date))), 0)
  from kinds where closed_at is not null
`)
  .trim()
  .split("\n")
  .map((line) => {
    const [name, value] = line.split("|");
    return [name, Number(value)];
  });

// The same cards and Needs attention groups through the metrics layer (task 6.1), for the
// default period.
const layer = psql(`
select 'metrics layer: ' || m.key, m.value
from public.metrics('{}', '{}', array[
  'initiatives_total', 'initiatives_in_progress', 'initiatives_completed', 'roadblocks',
  'overdue_updates', 'communications_active', 'communications_pending', 'followups_overdue',
  'blockers_open', 'unowned', 'avg_days_to_close']) m
order by m.key
`)
  .trim()
  .split("\n")
  .map((line) => {
    const [name, value] = line.split("|");
    return [name, Number(value)];
  });
metrics.push(...layer);

for (const [name, value] of metrics) {
  console.log(`${value > 0 ? "ok  " : "FAIL"} ${name}: ${value}`);
  if (!(value > 0)) failures.push(`metric has no demo data: ${name}`);
}

if (failures.length > 0) {
  console.error(`\n${failures.length} problem(s):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("\nSeed check passed.");
