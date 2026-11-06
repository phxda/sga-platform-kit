// Checks the "Done when" items of tasks 1.5 and 11.5:
//   1. both seeds run twice in a row without errors or duplicates (row counts of every public
//      table are identical after the first and the second run);
//   2. every metric in the metric table of the architecture brief has non-zero demo data, and
//      the finance tracker has non-zero demo data too (requests, actions, overdue, stalled).
// Needs Docker and `supabase start`. It never touches the main local database: it copies the
// schema of the main database (read only, no data) into a scratch database, and runs both
// seeds there. The scratch database is dropped at the end. Because the seeds are idempotent,
// this check is not part of `pnpm verify`, which runs against an empty catalog.
// Run: pnpm test:seed
import { execFileSync, execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const container =
  process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_sga-platform-kit";
const scratch = process.env.TEST_SEED_DB ?? "sga_test_seed";
if (!/^[a-z_][a-z0-9_]*$/.test(scratch) || scratch === "postgres") {
  throw new Error(
    `TEST_SEED_DB must be a scratch database name, got "${scratch}"`,
  );
}

function psql(sql, { db = scratch, quiet = true } = {}) {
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
      db,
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

// A fresh scratch database holding the main database's schema (no rows). The seeds supply the rows.
function createScratch() {
  psql(
    `drop database if exists ${scratch} with (force);\ncreate database ${scratch};\n`,
    { db: "postgres" },
  );
  execSync(
    `docker exec ${container} pg_dump -U postgres -d postgres --schema-only --no-owner --no-privileges` +
      ` | docker exec -i ${container} psql -U postgres -d ${scratch} -X -q -v ON_ERROR_STOP=0 > /dev/null 2>&1`,
    { stdio: ["ignore", "ignore", "ignore"] },
  );
}

function dropScratch() {
  psql(`drop database if exists ${scratch} with (force);\n`, {
    db: "postgres",
  });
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

createScratch();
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
console.log(
  `Seeds ran twice in ${scratch}; ${Object.keys(first).length} tables compared` +
    ` (finance: ${first.finance_requests} requests, ${first.finance_actions} actions after run 1).`,
);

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
union all select 'Finance requests', count(*) from public.finance_requests
union all select 'Finance actions', count(*) from public.finance_actions
union all select 'Finance requests overdue', count(*) from public.finance_requests
  where closed_at is null and not is_archived and due_date < current_date
union all select 'Finance requests stalled', count(*) from public.finance_requests f, public.settings s
  where f.closed_at is null and not f.is_archived
    and (f.status_changed_at at time zone 'America/New_York')::date + s.finance_stall_days <= current_date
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

dropScratch();

if (failures.length > 0) {
  console.error(`\n${failures.length} problem(s):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("\nSeed check passed.");
