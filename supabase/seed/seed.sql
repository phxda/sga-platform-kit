-- Production seed: the reference data every SGA database starts with (task 1.5).
--
-- Loaded by `supabase db reset` (config.toml) and `pnpm db:seed`. Safe to run any number of
-- times: every insert is `on conflict do nothing`, so rows an administrator has edited in
-- Settings are left alone. It never creates people, invitations or records; demo data lives
-- in demo.sql. Sources: DECISIONS.md D1, D6, D8, D11; ARCHITECTURE.md sections 3, 5.1 and 8.

begin;

-- The seven standing committees, plus Executive (kind 'executive', one row).
insert into public.committees (name, slug, kind, sort_order) values
  ('Academic Affairs', 'academic-affairs', 'standing', 1),
  ('Student Services', 'student-services', 'standing', 2),
  ('Civic Engagement', 'civic-engagement', 'standing', 3),
  ('Internal Affairs', 'internal-affairs', 'standing', 4),
  ('Health, Safety, and Sustainability', 'health-safety-sustainability', 'standing', 5),
  ('Committee on Student Organizations', 'committee-on-student-organizations', 'standing', 6),
  ('Finance', 'finance', 'standing', 7),
  ('Executive', 'executive', 'executive', 0)
on conflict do nothing;

-- D1 positions. Executive-group positions carry the fixed affiliation "Executive" (see
-- ARCHITECTURE.md 5.1). Committee Chair and Committee Vice Chair both grant committee_lead
-- (D1 default); the committee is chosen per assignment.
insert into public.positions
  (name, position_group, tier, requires_committee, requires_class_year, committee_id, committee_role, sort_order)
values
  ('President', 'executive', 'leadership', false, false, (select id from public.committees where kind = 'executive'), null, 1),
  ('Vice President (Exec VP)', 'executive', 'leadership', false, false, (select id from public.committees where kind = 'executive'), null, 2),
  ('Secretary', 'executive', 'leadership', false, false, (select id from public.committees where kind = 'executive'), null, 3),
  ('Treasurer', 'executive', 'executive', false, false, (select id from public.committees where kind = 'executive'), null, 4),
  ('Director of Communications', 'executive', 'executive', false, false, (select id from public.committees where kind = 'executive'), null, 5),
  ('Programming Chair', 'executive', 'executive', false, false, (select id from public.committees where kind = 'executive'), null, 6),
  ('President of the Senate (POTS)', 'senate_internal', 'leadership', false, false, null, null, 10),
  ('Vice President of the Senate (VPOTS)', 'senate_internal', 'leadership', false, false, null, null, 11),
  ('Committee Chair', 'senate_internal', 'committee_lead', true, false, null, 'chair', 12),
  ('Committee Vice Chair', 'senate_internal', 'committee_lead', true, false, null, 'vice_chair', 13),
  ('Caucus Senator', 'senate_external', 'senator', false, false, null, null, 20),
  ('Class of YYYY Senator', 'senate_external', 'senator', false, true, null, null, 21),
  ('KSAS Senator', 'senate_external', 'senator', false, false, null, null, 22),
  ('WSE Senator', 'senate_external', 'senator', false, false, null, null, 23),
  ('RSO Senator', 'senate_external', 'senator', false, false, null, null, 24),
  ('SGA Advisor', 'advisor', 'viewer', false, false, null, null, 30),
  ('LEED Director', 'advisor', 'viewer', false, false, null, null, 31)
on conflict do nothing;

-- D6: the holders of these two positions receive escalations.
insert into public.escalation_recipient_positions (position_id)
select p.id from public.positions p
where p.name in ('Vice President (Exec VP)', 'President of the Senate (POTS)')
on conflict do nothing;

-- Initiative statuses. The kind is what metrics count; the label is free (ARCHITECTURE.md 3).
insert into public.initiative_statuses (label, kind, sort_order, is_default) values
  ('Proposed', 'proposed', 1, true),
  ('Planned', 'planned', 2, false),
  ('In Progress', 'active', 3, false),
  ('Requires Attention', 'attention', 4, false),
  ('On Hold', 'paused', 5, false),
  ('Completed', 'done', 6, false),
  ('Abandoned / Discontinued', 'discontinued', 7, false)
on conflict do nothing;

insert into public.outcomes (label, sort_order) values
  ('Successful', 1),
  ('Partially successful', 2),
  ('Not successful', 3),
  ('Useful outcome despite discontinuing', 4)
on conflict do nothing;

-- One category per standing committee (named after it), plus Other.
insert into public.categories (label, committee_id, sort_order)
select c.name, c.id, c.sort_order
from public.committees c
where c.kind = 'standing'
on conflict do nothing;

insert into public.categories (label, committee_id, sort_order)
values ('Other', null, 8)
on conflict do nothing;

insert into public.communication_channels (label, kind, sort_order, is_default) values
  ('Email', 'email', 1, true),
  ('Meeting', 'meeting', 2, false),
  ('Call', 'call', 3, false),
  ('Other', 'other', 4, false)
on conflict do nothing;

insert into public.communication_statuses (label, kind, sort_order, is_default) values
  ('Awaiting response', 'awaiting_response', 1, true),
  ('Responded', 'responded', 2, false),
  ('Follow-up needed', 'follow_up', 3, false),
  ('Closed', 'closed', 4, false)
on conflict do nothing;

-- Finance request statuses (task 11.1), each mapped to a fixed kind like the other lists.
-- Paid, Denied and Withdrawn are closed kinds: closing a request needs an outcome note.
insert into public.finance_statuses (label, kind, sort_order, is_default) values
  ('Requested', 'requested', 1, true),
  ('Under review', 'in_review', 2, false),
  ('Approved', 'approved', 3, false),
  ('Paid', 'paid', 4, false),
  ('Denied', 'denied', 5, false),
  ('Withdrawn', 'withdrawn', 6, false)
on conflict do nothing;

-- Settings: one row whose column defaults are the D6, D8 (no logo, so the placeholder shows)
-- and D11 (autofill off) values.
insert into public.settings (id) values (true)
on conflict (id) do nothing;

commit;
