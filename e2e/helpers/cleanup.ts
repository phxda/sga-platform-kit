// Removes everything the end-to-end tests create, so the local database is back to what
// `pnpm db:reset` left and the pgTAP tests (which insert their own fixtures with fixed
// names) still pass after an e2e run. Test data is recognisable by construction:
//   members   @demo.sga.test (test users) and @e2e.example.edu (invitees)
//             except seed.* addresses, which are the demo seed (supabase/seed/demo.sql)
//   positions and committees whose names start with "E2E "
//   custom field definitions whose labels start with "E2E ", and their values on records
import { execFileSync } from "node:child_process";

const SQL = `
begin;
set local session_replication_role = replica;
create temp table e2e_members on commit drop as
  select id from public.members where (email like '%@demo.sga.test' and email not like 'seed.%') or email like '%@e2e.example.edu';
create temp table e2e_positions on commit drop as
  select id from public.positions where name like 'E2E %';
create temp table e2e_assignments on commit drop as
  select id from public.member_positions
  where member_id in (select id from e2e_members) or position_id in (select id from e2e_positions);
delete from public.audit_log where actor_id in (select id from e2e_members)
  or (table_name = 'members' and row_id in (select id from e2e_members))
  or (table_name = 'positions' and row_id in (select id from e2e_positions))
  or (table_name = 'member_positions' and row_id in (select id from e2e_assignments));
delete from public.invitations where member_id in (select id from e2e_members);
delete from public.member_positions where id in (select id from e2e_assignments);
delete from public.members where id in (select id from e2e_members);
delete from auth.users where (email like '%@demo.sga.test' and email not like 'seed.%') or email like '%@e2e.example.edu';
delete from public.positions where name like 'E2E %';
create temp table e2e_fields on commit drop as
  select entity::text as entity, key from public.custom_field_defs where label like 'E2E %';
update public.initiatives set custom_fields = custom_fields - array(select key from e2e_fields where entity = 'initiative')
  where custom_fields ?| array(select key from e2e_fields where entity = 'initiative');
update public.communications set custom_fields = custom_fields - array(select key from e2e_fields where entity = 'communication')
  where custom_fields ?| array(select key from e2e_fields where entity = 'communication');
update public.contacts set custom_fields = custom_fields - array(select key from e2e_fields where entity = 'contact')
  where custom_fields ?| array(select key from e2e_fields where entity = 'contact');
update public.departments set custom_fields = custom_fields - array(select key from e2e_fields where entity = 'department')
  where custom_fields ?| array(select key from e2e_fields where entity = 'department');
delete from public.audit_log where field in (select 'custom_fields.' || key from e2e_fields);
delete from public.custom_field_defs where label like 'E2E %';
delete from public.committees where name like 'E2E %';
commit;
`;

const CONTAINER = "supabase_db_sga-platform-kit";

export function cleanupE2eData() {
  try {
    execFileSync(
      "docker",
      [
        "exec",
        "-i",
        CONTAINER,
        "psql",
        "-U",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
        "-q",
      ],
      { input: SQL, stdio: ["pipe", "pipe", "pipe"] },
    );
  } catch (error) {
    const detail =
      (error as { stderr?: Buffer }).stderr?.toString() ?? String(error);
    console.warn(
      `[e2e] cleanup failed (is the local database up?):\n${detail}`,
    );
  }
}
