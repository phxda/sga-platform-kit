-- Task 1.3: every cell of the final access matrix (ARCHITECTURE.md 5.2) for every tier.
--
-- Each row of tests.matrix is one operation that exercises a matrix cell, with the
-- expected answer for viewer, executive, senator, committee_lead and leadership, in that
-- order. Every operation runs as a member holding exactly that tier's default position and
-- is rolled back, so rows don't affect each other. "No" means RLS hid or refused the rows,
-- a grant was missing (42501), or the abandon/originator guard fired (SG008/SG009).
--
-- Controls: each operation also runs as postgres (bypassing RLS) with every tier's JWT and
-- must succeed, so no "no" in this file can pass because the operation itself is broken.
-- Operations that only ask a capability question have no control.
begin;
\ir fixtures/rls.psql

create table tests.matrix (
  ord serial primary key,
  area text not null,
  label text not null,
  op text not null,
  expect boolean[] not null check (cardinality(expect) = 5),
  control boolean not null default true
);

insert into tests.matrix (area, label, op, expect, control) values
-- Home, Initiatives, Communications, Committees, Contacts and Departments: read all records
('Read records', 'read an initiative',
  $$select 1 from public.initiatives where id = tests.id('ini_other')$$, '{t,t,t,t,t}', true),
('Read records', 'read a communication',
  $$select 1 from public.communications where id = tests.id('com_other')$$, '{t,t,t,t,t}', true),
('Read records', 'read a committee',
  $$select 1 from public.committees where id = tests.id('committee:aa')$$, '{t,t,t,t,t}', true),
('Read records', 'read a contact',
  $$select 1 from public.contacts where id = tests.id('con_1')$$, '{t,t,t,t,t}', true),
('Read records', 'read a department',
  $$select 1 from public.departments where id = tests.id('dep_1')$$, '{t,t,t,t,t}', true),
('Read records', 'read another member and their positions',
  $$select 1 from public.member_position_details where member_id = tests.id('member:other') and is_current$$,
  '{t,t,t,t,t}', true),
('Read records', 'read a next action on an initiative',
  $$select 1 from public.tasks where id = tests.id('task_linked')$$, '{t,t,t,t,t}', true),

-- Create initiative (D2)
('Create initiative', 'create an initiative as its originator',
  $$insert into public.initiatives (title, description, category_id, status_id, target_date)
    values ('New idea', 'Objectives', tests.id('category:other'), tests.id('status:proposed'), current_date + 30)$$,
  '{f,f,t,t,t}', true),

-- Edit initiative
('Edit initiative', 'edit one you originated and lead',
  $$update public.initiatives set notes = 'edited' where id = tests.id('ini_own:' || tests.actor())$$,
  '{f,f,t,t,t}', true),
('Edit initiative', 'edit one you lead but did not originate',
  $$update public.initiatives set notes = 'edited' where id = tests.id('ini_led:' || tests.actor())$$,
  '{f,f,t,t,t}', true),
('Edit initiative', 'edit one in your committee (Academic Affairs) you do not own',
  $$update public.initiatives set notes = 'edited' where id = tests.id('ini_aa')$$, '{f,f,f,t,t}', true),
('Edit initiative', 'edit one of another committee (Student Services)',
  $$update public.initiatives set notes = 'edited' where id = tests.id('ini_ss')$$, '{f,f,f,f,t}', true),
('Edit initiative', 'edit any other initiative',
  $$update public.initiatives set notes = 'edited' where id = tests.id('ini_other')$$, '{f,f,f,f,t}', true),

-- Abandon ("delete") initiative (D7)
('Abandon initiative', 'abandon one you originated',
  $$update public.initiatives set status_id = tests.id('status:abandoned'), outcome_id = tests.id('outcome:useful'),
      outcome_explanation = 'No longer needed' where id = tests.id('ini_own:' || tests.actor())$$,
  '{f,f,t,t,t}', true),
('Abandon initiative', 'abandon one you lead but did not originate',
  $$update public.initiatives set status_id = tests.id('status:abandoned'), outcome_id = tests.id('outcome:useful'),
      outcome_explanation = 'No longer needed' where id = tests.id('ini_led:' || tests.actor())$$,
  '{f,f,f,f,t}', true),
('Abandon initiative', 'abandon one in your committee you did not originate',
  $$update public.initiatives set status_id = tests.id('status:abandoned'), outcome_id = tests.id('outcome:useful'),
      outcome_explanation = 'No longer needed' where id = tests.id('ini_aa')$$,
  '{f,f,f,f,t}', true),
('Abandon initiative', 'abandon any other initiative',
  $$update public.initiatives set status_id = tests.id('status:abandoned'), outcome_id = tests.id('outcome:useful'),
      outcome_explanation = 'No longer needed' where id = tests.id('ini_ss')$$,
  '{f,f,f,f,t}', true),

-- Log communication, contact, department, decision, follow-up, document; link records
('Log records', 'log a communication',
  $$insert into public.communications (contact_id, channel_id, subject, summary, status_id)
    values (tests.id('con_1'), tests.id('channel:email'), 'Met the dean', 'Summary', tests.id('comm_status:awaiting'))$$,
  '{f,t,t,t,t}', true),
('Log records', 'add a contact',
  $$insert into public.contacts (full_name) values ('New Contact')$$, '{f,t,t,t,t}', true),
('Log records', 'add a department',
  $$insert into public.departments (name) values ('New Office')$$, '{f,t,t,t,t}', true),
('Log records', 'log a decision',
  $$insert into public.decisions (title, decided_by) values ('Adopted', 'Senate vote, 18-3')$$, '{f,t,t,t,t}', true),
('Log records', 'add a follow-up to a communication',
  $$insert into public.tasks (title, owner_id, due_date, communication_id)
    values ('Follow up', private.current_member_id(), current_date + 7, tests.id('com_other'))$$,
  '{f,t,t,t,t}', true),
('Log records', 'add a document link',
  $$insert into public.documents (title, kind, url) values ('Minutes', 'link', 'https://example.edu/minutes')$$,
  '{f,t,t,t,t}', true),
('Log records', 'link two records',
  $$insert into public.record_links (a_type, a_id, b_type, b_id)
    values ('initiative', tests.id('ini_other'), 'contact', tests.id('con_1'))$$,
  '{f,t,t,t,t}', true),

-- Request an update from an owner
('Request an update', 'request one on your committee''s initiative',
  $$insert into public.update_requests (initiative_id, message) values (tests.id('ini_aa'), 'Any news?')$$,
  '{f,f,f,t,t}', true),
('Request an update', 'request one on another committee''s initiative',
  $$insert into public.update_requests (initiative_id, message) values (tests.id('ini_ss'), 'Any news?')$$,
  '{f,f,f,f,t}', true),
('Request an update', 'request one on an initiative with no committee',
  $$insert into public.update_requests (initiative_id, message) values (tests.id('ini_other'), 'Any news?')$$,
  '{f,f,f,f,t}', true),

-- Calendar and Follow-Ups: own items, Leadership everyone's
('Calendar and Follow-Ups', 'see your own standalone task',
  $$select 1 from public.tasks where id = tests.id('task_own:' || tests.actor())$$, '{t,t,t,t,t}', true),
('Calendar and Follow-Ups', 'see another member''s standalone task',
  $$select 1 from public.tasks where id = tests.id('task_other')$$, '{f,f,f,f,t}', true),
('Calendar and Follow-Ups', 'see another member''s reminders',
  $$select 1 from public.reminder_log where id = tests.id('reminder:other')$$, '{f,f,f,f,t}', true),

-- Own Senator report in My Work (D4)
('Own Senator report', 'generate your own Senator report',
  $$select 1 where private.has_capability('own_senator_report')$$, '{f,f,t,t,t}', false),

-- Committee report in the Committees tab (D4)
('Committee report', 'generate your committee''s report (Academic Affairs)',
  $$select 1 where private.can_view_committee_report(tests.id('committee:aa'))$$, '{f,f,f,t,t}', false),
('Committee report', 'generate another committee''s report (Student Services)',
  $$select 1 where private.can_view_committee_report(tests.id('committee:ss'))$$, '{f,f,f,f,t}', false),

-- Reports and Analytics tab (D4)
('Reports and Analytics', 'open saved reports',
  $$select 1 from public.saved_reports where id = tests.id('report:leadership')$$, '{f,f,f,f,t}', true),
('Reports and Analytics', 'save a custom report',
  $$insert into public.saved_reports (name, definition) values ('Mine', '{"source": "initiatives"}')$$,
  '{f,f,f,f,t}', true),
('Reports and Analytics', 'hold the Reports tab capability',
  $$select 1 where private.has_capability('reports_tab')$$, '{f,f,f,f,t}', false),

-- Settings and Administration (D3)
('Settings and Administration', 'change reminder settings (D6)',
  $$update public.settings set overdue_update_days = 10$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'turn on autofill (D11)',
  $$update public.settings set autofill_enabled = true$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'add a member',
  $$insert into public.members (email) values ('new.member@rls.test')$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'rename a member',
  $$update public.members set full_name = 'Renamed' where id = tests.id('member:other')$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'add a position',
  $$insert into public.positions (name, position_group, tier) values ('Webmaster', 'executive', 'executive')$$,
  '{f,f,f,f,t}', true),
('Settings and Administration', 'change a position''s tier (D1)',
  $$update public.positions set tier = 'senator' where id = tests.id('position:advisor')$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'assign a position',
  $$insert into public.member_positions (member_id, position_id)
    values (tests.id('member:nopos'), tests.id('position:caucus'))$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'remove a position',
  $$update public.member_positions set ended_at = now() where id = tests.id('assignment:other')$$,
  '{f,f,f,f,t}', true),
('Settings and Administration', 'see invitations (D5)',
  $$select 1 from public.invitations where id = tests.id('invitation:invited')$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'send an invitation (D5)',
  $$insert into public.invitations (member_id, email, token_hash, expires_at)
    values (tests.id('member:nopos'), 'nopos@rls.test', 'hash-new', now() + interval '14 days')$$,
  '{f,f,f,f,t}', true),
('Settings and Administration', 'resend an invitation (D5)',
  $$update public.invitations set token_hash = 'hash-resent', send_count = send_count + 1, last_sent_at = now()
    where id = tests.id('invitation:invited')$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'add a term',
  $$insert into public.terms (name, starts_on, ends_on) values ('Fall 2099', '2099-08-25', '2099-12-20')$$,
  '{f,f,f,f,t}', true),
('Settings and Administration', 'add a committee',
  $$insert into public.committees (name, slug) values ('Elections', 'elections')$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'add an initiative status',
  $$insert into public.initiative_statuses (label, kind) values ('Blocked', 'attention')$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'add an outcome',
  $$insert into public.outcomes (label) values ('Deferred')$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'edit a category',
  $$update public.categories set description = 'Anything else' where id = tests.id('category:other')$$,
  '{f,f,f,f,t}', true),
('Settings and Administration', 'add a channel',
  $$insert into public.communication_channels (label, kind) values ('Text message', 'other')$$,
  '{f,f,f,f,t}', true),
('Settings and Administration', 'add a communication status',
  $$insert into public.communication_statuses (label, kind) values ('Escalated', 'follow_up')$$,
  '{f,f,f,f,t}', true),
('Settings and Administration', 'add a custom field',
  $$insert into public.custom_field_defs (entity, key, label, field_type)
    values ('initiative', 'budget', 'Budget', 'number')$$, '{f,f,f,f,t}', true),
('Settings and Administration', 'add an escalation recipient position (D6)',
  $$insert into public.escalation_recipient_positions (position_id) values (tests.id('position:advisor'))$$,
  '{f,f,f,f,t}', true),
('Settings and Administration', 'see access changes in the audit log',
  $$select 1 from public.audit_log where entity_type = 'member' and entity_id = tests.id('member:other')$$,
  '{f,f,f,f,t}', true),

-- Committee roster
('Committee roster', 'add a member to your committee''s roster',
  $$insert into public.committee_memberships (committee_id, member_id)
    values (tests.id('committee:aa'), tests.id('member:nopos'))$$, '{f,f,f,t,t}', true),
('Committee roster', 'add a member to another committee''s roster',
  $$insert into public.committee_memberships (committee_id, member_id)
    values (tests.id('committee:ss'), tests.id('member:nopos'))$$, '{f,f,f,f,t}', true),

-- Assign relationship owners (liaisons)
('Relationship owners', 'assign a liaison to a department',
  $$insert into public.relationship_owners (member_id, department_id, role_label)
    values (tests.id('member:other'), tests.id('dep_1'), 'Student Services Liaison')$$, '{f,f,f,t,t}', true),
('Relationship owners', 'end a liaison',
  $$update public.relationship_owners set ended_at = now() where id = tests.id('rel_owner:other')$$,
  '{f,f,f,t,t}', true),

-- Edit or close others' communications, tasks, decisions, documents; remove any link
('Edit others'' records', 'edit a communication you logged',
  $$update public.communications set summary = 'Edited' where id = tests.id('com_own:' || tests.actor())$$,
  '{f,t,t,t,t}', true),
('Edit others'' records', 'edit another member''s communication',
  $$update public.communications set summary = 'Edited' where id = tests.id('com_other')$$, '{f,f,f,f,t}', true),
('Edit others'' records', 'close your own task',
  $$update public.tasks set status = 'done' where id = tests.id('task_own:' || tests.actor())$$,
  '{t,t,t,t,t}', true),
('Edit others'' records', 'close another member''s task',
  $$update public.tasks set status = 'done' where id = tests.id('task_other')$$, '{f,f,f,f,t}', true),
('Edit others'' records', 'edit a decision you logged',
  $$update public.decisions set description = 'Edited' where id = tests.id('dec_own:' || tests.actor())$$,
  '{f,t,t,t,t}', true),
('Edit others'' records', 'edit another member''s decision',
  $$update public.decisions set description = 'Edited' where id = tests.id('dec_other')$$, '{f,f,f,f,t}', true),
('Edit others'' records', 'edit another member''s document',
  $$update public.documents set title = 'Renamed' where id = tests.id('doc_other')$$, '{f,f,f,f,t}', true),
('Edit others'' records', 'remove another member''s link',
  $$delete from public.record_links where id = tests.id('link_other')$$, '{f,f,f,f,t}', true),

-- Personal notebook: owner only, every tier
('Personal notebook', 'read your own personal entry',
  $$select 1 from public.notebook_entries where id = tests.id('nb_personal:' || tests.actor())$$,
  '{t,t,t,t,t}', true),
('Personal notebook', 'write in your personal notebook',
  $$update public.notebook_entries set body = 'More thoughts' where id = tests.id('nb_personal:' || tests.actor())$$,
  '{t,t,t,t,t}', true),
('Personal notebook', 'add a personal entry',
  $$insert into public.notebook_entries (title, body) values ('Idea', 'Draft')$$, '{t,t,t,t,t}', true),
('Personal notebook', 'read another member''s personal entry',
  $$select 1 from public.notebook_entries where id = tests.id('nb_personal:other')$$, '{f,f,f,f,f}', true),
('Personal notebook', 'edit another member''s personal entry',
  $$update public.notebook_entries set body = 'x' where id = tests.id('nb_personal:other')$$, '{f,f,f,f,f}', true),
('Personal notebook', 'delete another member''s personal entry',
  $$delete from public.notebook_entries where id = tests.id('nb_personal:other')$$, '{f,f,f,f,f}', true),

-- Shared notebook: own; Leadership also reads everyone's
('Shared notebook', 'read your own shared entry',
  $$select 1 from public.notebook_entries where id = tests.id('nb_shared:' || tests.actor())$$, '{t,t,t,t,t}', true),
('Shared notebook', 'read another member''s shared entry',
  $$select 1 from public.notebook_entries where id = tests.id('nb_shared:other')$$, '{f,f,f,f,t}', true),
('Shared notebook', 'edit another member''s shared entry',
  $$update public.notebook_entries set body = 'x' where id = tests.id('nb_shared:other')$$, '{f,f,f,f,f}', true);

select plan((select (count(*) * 5 + count(*) filter (where control))::int from tests.matrix));

-- One assertion per cell per tier. The ordered subquery (offset 0 keeps it a fence) makes
-- evaluation follow the TAP numbering.
select is(
  tests.can_as(s.tier, s.op), s.expected,
  format('%s: %s | %s %s', s.area, s.label, s.tier, case when s.expected then 'can' else 'cannot' end))
from (
  select m.ord, t.n, t.tier, m.area, m.label, m.op, m.expect[t.n] as expected
  from tests.matrix m
  cross join unnest(array['viewer', 'executive', 'senator', 'committee_lead', 'leadership']) with ordinality t (tier, n)
  order by m.ord, t.n
  offset 0
) s;

select ok(
  (select bool_and(tests.owner_can(t.tier, m.op))
   from unnest(array['viewer', 'executive', 'senator', 'committee_lead', 'leadership']) t (tier)),
  format('control: "%s" succeeds for every tier with RLS bypassed', m.label))
from (select * from tests.matrix where control order by ord offset 0) m;

select * from finish();
rollback;
