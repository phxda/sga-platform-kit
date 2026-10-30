-- Task 1.3: personal workspace, notifications, job tables, reports, autofill and audit log
-- (ARCHITECTURE.md 5.3), and the rules for everyone (5.8): invited, deactivated and
-- position-less members and anon see nothing, and no client writes an actor or system column.
begin;
\ir fixtures/rls.psql

select plan(41 + 4 * (
  select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')));

-- Notebook: personal is owner-only by every route, Leadership included -------------------------

select ok(not tests.can_as('leadership', $$select 1 from public.notebook_entries
  where visibility = 'personal' and owner_id <> tests.id('member:leadership')$$),
  'Leadership reads no one else''s personal entries');
select is(tests.count_as('leadership', $$select count(*) from public.notebook_entries where visibility = 'shared'$$), 6::bigint,
  'Leadership reads every shared entry');
select ok(tests.can_as('senator', $$update public.notebook_entries set visibility = 'shared'
  where id = tests.id('nb_personal:senator')$$), 'an owner shares a personal entry');
select ok(tests.can_as('senator', $$delete from public.notebook_entries where id = tests.id('nb_personal:senator')$$),
  'an owner deletes their entry');
select ok(not tests.can_as('leadership', $$delete from public.notebook_entries where id = tests.id('nb_shared:other')$$),
  'Leadership cannot delete someone''s shared entry');
select ok(not tests.can_as('senator', $$insert into public.notebook_entries (owner_id, body)
  values (tests.id('member:other'), 'Planted')$$), 'nobody writes into someone else''s notebook');
select ok(not tests.can_as('leadership', $$update public.notebook_entries set visibility = 'shared'
  where id = tests.id('nb_personal:other')$$), 'nobody else can share a personal entry');

-- Notifications (database-only) ------------------------------------------------------------------

select is(tests.count_as('senator', $$select count(*) from public.notifications$$), 1::bigint,
  'a member sees only their own notifications');
select ok(tests.can_as('senator', $$update public.notifications set read_at = now() where id = tests.id('notification:senator')$$),
  'and marks them read');
select ok(not tests.can_as('senator', $$update public.notifications set title = 'x' where id = tests.id('notification:senator')$$),
  'but can change nothing else');
select ok(not tests.can_as('leadership', $$update public.notifications set read_at = now() where id = tests.id('notification:other')$$),
  'Leadership cannot read or mark someone else''s');
select ok(not tests.can_as('leadership', $$insert into public.notifications (recipient_id, event, title, url)
  values (tests.id('member:other'), 'escalated', 'Fake', '/')$$), 'Leadership cannot create notifications');
select ok(not tests.can_as('senator', $$delete from public.notifications where id = tests.id('notification:senator')$$),
  'notifications are not deleted by clients');

select ok(tests.can_as('senator', $$insert into public.notification_preferences (event, email_enabled)
  values ('task_due_soon', false)$$), 'a member sets their own email preference');
select ok(not tests.can_as('senator', $$insert into public.notification_preferences (member_id, event, email_enabled)
  values (tests.id('member:other'), 'task_due_soon', false)$$), 'but not someone else''s');
select ok(not tests.can_as('leadership', $$select 1 from public.notification_preferences$$),
  'and nobody reads someone else''s');
select ok(tests.can_as('other', $$update public.notification_preferences set email_enabled = true$$),
  'the owner changes theirs');
select ok(tests.can_as('other', $$delete from public.notification_preferences$$), 'and resets it');

-- Calendar feeds, reminder log ---------------------------------------------------------------------

select ok(tests.can_as('other', $$select 1 from public.calendar_feeds$$), 'a member sees their own calendar feed row');
select ok(not tests.can_as('leadership', $$select 1 from public.calendar_feeds$$),
  'nobody else does, Leadership included (the token hash is private)');
select ok(not tests.can_as('other', $$insert into public.calendar_feeds (member_id, token_hash)
  values (tests.id('member:other'), 'mine')$$), 'feeds are created only by reset_calendar_token (5.4)');
select ok(tests.can_as('other', $$select 1 from public.reminder_log where id = tests.id('reminder:other')$$),
  'a member sees reminders sent to them');
select ok(not tests.can_as('leadership', $$insert into public.reminder_log (kind, subject_type, subject_id, period_key,
  overdue_since, recipient_id) values ('reminder', 'task', tests.id('task_other'), 'x', current_date,
  tests.id('member:other'))$$), 'Leadership cannot write the reminder log');

-- Saved reports (D4) -------------------------------------------------------------------------------

select tests.add_member('leadership_2');
select tests.assign('leadership_2', 'president');
select ok(tests.can_as('leadership_2', $$select 1 from public.saved_reports where id = tests.id('report:leadership')$$),
  'Leadership reads each other''s saved reports');
select ok(not tests.can_as('leadership_2', $$update public.saved_reports set name = 'Mine now'
  where id = tests.id('report:leadership')$$), 'but only the owner edits one');
select ok(not tests.can_as('leadership_2', $$delete from public.saved_reports where id = tests.id('report:leadership')$$),
  'or deletes it');
select ok(tests.can_as('leadership', $$update public.saved_reports set name = 'Renamed' where id = tests.id('report:leadership')$$),
  'the owner edits it');
update public.member_positions set ended_at = now() where id = tests.id('assignment:leadership');
select ok(not tests.can_as('leadership', $$update public.saved_reports set name = 'x' where id = tests.id('report:leadership')$$),
  'an owner who leaves Leadership can no longer edit it');
update public.member_positions set ended_at = null where id = tests.id('assignment:leadership');

-- Autofill usage (D11) ------------------------------------------------------------------------------

select ok(tests.can_as('other', $$select 1 from public.autofill_calls$$), 'a member sees their own autofill calls');
select ok(not tests.can_as('senator', $$select 1 from public.autofill_calls$$), 'but not other members''');
select ok(tests.can_as('leadership', $$select 1 from public.autofill_calls$$), 'Leadership sees all (Settings > Autofill)');
select ok(tests.can_as('executive', $$insert into public.autofill_calls (model, succeeded) values ('claude-haiku-5-5', true)$$),
  'a logger records their own call');
select ok(not tests.can_as('viewer', $$insert into public.autofill_calls (model, succeeded) values ('claude-haiku-5-5', true)$$),
  'a Viewer cannot (they cannot log communications)');

-- Audit log -------------------------------------------------------------------------------------------

select ok(tests.can_as('viewer', $$select 1 from public.audit_log where entity_type = 'initiative'
  and entity_id = tests.id('ini_other')$$), 'an initiative''s changelog is readable with the initiative');
select ok(tests.can_as('viewer', $$select 1 from public.audit_log where entity_type = 'communication'$$),
  'so is a communication''s history');
select ok(not tests.can_as('committee_lead', $$select 1 from public.audit_log where entity_type in ('member', 'position')$$),
  'access changes are not readable below Leadership');
select ok(not tests.can_as('leadership', $$insert into public.audit_log (entity_type, entity_id, table_name, row_id, action)
  values ('initiative', tests.id('ini_other'), 'initiatives', tests.id('ini_other'), 'update')$$),
  'Leadership cannot write the audit log');
select ok(not tests.can_as('leadership', $$delete from public.audit_log$$), 'or erase it');

-- No client writes an actor or system column (column grants, ARCHITECTURE.md 3.1) -------------------

create temp table guarded_columns as
select c.table_name::text, c.column_name::text
from information_schema.columns c
join pg_class t on t.relname = c.table_name and t.relnamespace = 'public'::regnamespace and t.relkind = 'r'
where c.table_schema = 'public'
  and (
    c.column_name in ('ref', 'created_at', 'created_by', 'updated_at', 'updated_by', 'author_id', 'raised_by',
                      'requested_by', 'uploaded_by', 'assigned_by', 'added_by', 'invited_by', 'recorded_by',
                      'closed_at', 'closed_by', 'status_changed_at', 'last_update_at', 'resolved_by',
                      'search_vector', 'display_name')
    or (c.table_name, c.column_name) in (
      values ('notebook_entries', 'owner_id'), ('saved_reports', 'owner_id'), ('autofill_calls', 'member_id'),
             ('notification_preferences', 'member_id'), ('members', 'status'), ('members', 'user_id'),
             ('members', 'profile_confirmed_at'), ('members', 'activated_at'), ('members', 'deactivated_at'),
             ('members', 'deactivated_by'), ('invitations', 'accepted_at'), ('communication_commitments', 'resolved_at'),
             ('update_requests', 'resolved_at'), ('update_requests', 'resolved_by_update_id'))
    or c.table_name in ('audit_log', 'reminder_log', 'calendar_feeds')
    or (c.table_name = 'notifications' and c.column_name <> 'read_at')
  );
select cmp_ok((select count(*)::int from guarded_columns), '>', 90, 'the guarded column list covers every table');
select is(
  array(select format('%s.%s', table_name, column_name) from guarded_columns
        where has_column_privilege('authenticated', format('public.%I', table_name), column_name, 'INSERT')
           or has_column_privilege('authenticated', format('public.%I', table_name), column_name, 'UPDATE')
        order by 1),
  '{}'::text[], 'authenticated has no INSERT or UPDATE grant on any actor or system column');
select is(
  array(select format('%s.%s', table_name, column_name) from guarded_columns
        where has_column_privilege('anon', format('public.%I', table_name), column_name, 'SELECT')
        order by 1),
  '{}'::text[], 'anon cannot read any of them either');

-- Everyone else sees nothing: every table and view in public ----------------------------------------

select is(tests.count_as('invited', format('select count(*) from public.%I', r.relname)), 0::bigint,
  format('an invited member with a JWT sees no rows in %s', r.relname))
from (select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')
      order by relname offset 0) r;

select is(tests.count_as('deactivated', format('select count(*) from public.%I', r.relname)), 0::bigint,
  format('a deactivated member with a still-valid JWT sees no rows in %s', r.relname))
from (select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')
      order by relname offset 0) r;

select is(tests.count_as('nopos', format('select count(*) from public.%I', r.relname)),
  case when r.relname = 'members' then 1::bigint else 0::bigint end,
  format('an active member with no positions sees %s in %s',
         case when r.relname = 'members' then 'only their own row' else 'no rows' end, r.relname))
from (select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')
      order by relname offset 0) r;

select throws_ok(format('select tests.run_as(%L, %L)', 'anon', format('select count(*) from public.%I', r.relname)),
  '42501', null, format('anon is refused %s', r.relname))
from (select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')
      order by relname offset 0) r;

select * from finish();
rollback;
