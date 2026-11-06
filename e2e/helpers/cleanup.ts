// Removes everything the end-to-end tests create, so the local database is back to what
// `pnpm db:reset` left and the pgTAP tests (which insert their own fixtures with fixed
// names) still pass after an e2e run. Test data is recognisable by construction:
//   members   @demo.sga.test (test users) and @e2e.example.edu (invitees)
//             except seed.* addresses, which are the demo seed (supabase/seed/demo.sql)
//   positions and committees whose names start with "E2E "
//   contacts, departments and their communications whose names start with "E2E ", and
//             communications made by (or logged by) the test members, with their responses,
//             commitments, participants, follow-up tasks, links and history
//   reminder_log and the overdue/escalation/due-soon notifications of everyone: the reminder job
//             (/api/jobs/reminders) runs over the whole demo seed, which has none of its own
//   notebook entries, notifications (received, or caused by) and notification preferences of the
//             test members
//   calendar links (calendar_feeds) of the test members
//   tasks whose titles start with "E2E "
//   initiatives whose titles start with "E2E ", with their owners, links, updates, update
//             requests, blockers and history
//   documents and decisions whose titles start with "E2E ", with their links, and every
//             file in the documents bucket under those documents or uploaded by a test member
//   list entries (statuses, channels, outcomes) and autofill_calls rows made by the Settings spec
//   custom field definitions whose labels start with "E2E ", and their values on records
//   finance requests whose titles start with "E2E ", with their actions, links and history
//   meeting minutes whose titles start with "E2E ", or of an E2E committee, or uploaded by a
//             test member, with their suggestions (their files are documents titled "E2E ")
import { execFileSync } from "node:child_process";
import { admin } from "./supabase";

const SQL = `
begin;
set local session_replication_role = replica;
-- Communications made by e2e members or with E2E contacts, with everything under them.
create temp table e2e_test_members on commit drop as
  select id from public.members where (email like '%@demo.sga.test' and email not like 'seed.%') or email like '%@e2e.example.edu';
create temp table e2e_member_comms on commit drop as
  select id from public.communications
  where responsible_member_id in (select id from e2e_test_members)
     or created_by in (select id from e2e_test_members)
     or contact_id in (select id from public.contacts where full_name like 'E2E %');
delete from public.audit_log where entity_type = 'communication' and entity_id in (select id from e2e_member_comms);
delete from public.record_links where (a_type = 'communication' and a_id in (select id from e2e_member_comms))
  or (b_type = 'communication' and b_id in (select id from e2e_member_comms));
delete from public.tasks where communication_id in (select id from e2e_member_comms);
delete from public.communication_participants where communication_id in (select id from e2e_member_comms);
delete from public.communication_responses where communication_id in (select id from e2e_member_comms);
delete from public.communication_commitments where communication_id in (select id from e2e_member_comms);
delete from public.communications where id in (select id from e2e_member_comms);
delete from public.communication_participants where member_id in (select id from e2e_test_members);
delete from public.communication_responses where recorded_by in (select id from e2e_test_members);
create temp table e2e_minutes on commit drop as
  select id from public.meeting_minutes
  where title like 'E2E %'
     or committee_id in (select id from public.committees where name like 'E2E %')
     or uploaded_by in (select id from e2e_test_members);
delete from public.minutes_suggestions where minutes_id in (select id from e2e_minutes);
delete from public.meeting_minutes where id in (select id from e2e_minutes);
create temp table e2e_finance on commit drop as
  select id from public.finance_requests where title like 'E2E %';
delete from public.audit_log where entity_type = 'finance_request' and entity_id in (select id from e2e_finance);
delete from public.record_links where (a_type = 'finance_request' and a_id in (select id from e2e_finance))
  or (b_type = 'finance_request' and b_id in (select id from e2e_finance));
delete from public.finance_actions where finance_request_id in (select id from e2e_finance);
delete from public.finance_requests where id in (select id from e2e_finance);
create temp table e2e_initiatives on commit drop as
  select id from public.initiatives where title like 'E2E %';
delete from public.audit_log where entity_type = 'initiative' and entity_id in (select id from e2e_initiatives);
delete from public.record_links where (a_type = 'initiative' and a_id in (select id from e2e_initiatives))
  or (b_type = 'initiative' and b_id in (select id from e2e_initiatives));
delete from public.tasks where initiative_id in (select id from e2e_initiatives);
delete from public.update_requests where initiative_id in (select id from e2e_initiatives);
delete from public.progress_updates where initiative_id in (select id from e2e_initiatives);
delete from public.blockers where initiative_id in (select id from e2e_initiatives);
delete from public.initiative_owners where initiative_id in (select id from e2e_initiatives);
delete from public.initiatives where id in (select id from e2e_initiatives);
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
delete from public.reminder_log;
delete from public.notifications
  where event in ('task_overdue', 'initiative_update_overdue', 'escalated', 'task_due_soon');
delete from public.notebook_entries where owner_id in (select id from e2e_members);
delete from public.saved_reports where owner_id in (select id from e2e_members) or name like 'E2E %';
delete from public.notifications where recipient_id in (select id from e2e_members) or actor_id in (select id from e2e_members);
delete from public.notification_preferences where member_id in (select id from e2e_members);
delete from public.invitations where member_id in (select id from e2e_members);
delete from public.member_positions where id in (select id from e2e_assignments);
delete from public.update_requests where requested_by in (select id from e2e_members);
delete from public.calendar_feeds where member_id in (select id from e2e_members);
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
create temp table e2e_tasks on commit drop as
  select id from public.tasks where title like 'E2E %';
delete from public.audit_log where table_name = 'tasks' and row_id in (select id from e2e_tasks);
delete from public.tasks where id in (select id from e2e_tasks);
delete from public.committees where name like 'E2E %';
delete from public.autofill_calls where model like 'e2e-%';
delete from public.initiative_statuses where label like 'E2E %';
delete from public.communication_channels where label like 'E2E %';
delete from public.outcomes where label like 'E2E %';
create temp table e2e_contacts on commit drop as
  select id from public.contacts where full_name like 'E2E %';
create temp table e2e_departments on commit drop as
  select id from public.departments where name like 'E2E %';
create temp table e2e_comms on commit drop as
  select id from public.communications where contact_id in (select id from e2e_contacts);
delete from public.audit_log where table_name = 'communications' and row_id in (select id from e2e_comms);
delete from public.record_links where (a_type = 'communication' and a_id in (select id from e2e_comms))
  or (a_type = 'contact' and a_id in (select id from e2e_contacts)) or (b_type = 'contact' and b_id in (select id from e2e_contacts))
  or (b_type = 'department' and b_id in (select id from e2e_departments));
delete from public.communications where id in (select id from e2e_comms);
delete from public.relationship_owners where contact_id in (select id from e2e_contacts)
  or department_id in (select id from e2e_departments);
delete from public.contacts where id in (select id from e2e_contacts);
delete from public.departments where id in (select id from e2e_departments);
create temp table e2e_documents on commit drop as
  select id from public.documents where title like 'E2E %';
create temp table e2e_decisions on commit drop as
  select id from public.decisions where title like 'E2E %';
delete from public.record_links
  where (a_type = 'document' and a_id in (select id from e2e_documents))
     or (b_type = 'document' and b_id in (select id from e2e_documents))
     or (a_type = 'decision' and a_id in (select id from e2e_decisions))
     or (b_type = 'decision' and b_id in (select id from e2e_decisions));
delete from public.documents where id in (select id from e2e_documents);
delete from public.decisions where id in (select id from e2e_decisions);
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

const STORAGE_SQL = `
select name from storage.objects
where bucket_id = 'documents'
  and (split_part(name, '/', 1) in (select id::text from public.documents where title like 'E2E %')
       or owner_id in (select id::text from auth.users
                       where (email like '%@demo.sga.test' and email not like 'seed.%') or email like '%@e2e.example.edu'));
`;

/**
 * Removes the files the tests uploaded, through the Storage API (deleting storage.objects rows
 * would leave the bytes behind). Run before `cleanupE2eData`, which forgets which documents
 * were the tests'.
 */
export async function cleanupE2eStorage() {
  try {
    const out = execFileSync(
      "docker",
      ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-At", "-q"],
      { input: STORAGE_SQL, stdio: ["pipe", "pipe", "pipe"] },
    )
      .toString()
      .split("\n")
      .filter(Boolean);
    if (out.length === 0) return;
    const { error } = await admin().storage.from("documents").remove(out);
    if (error) throw error;
  } catch (error) {
    console.warn(`[e2e] storage cleanup failed:\n${String(error)}`);
  }
}
