-- Demo seed: realistic local data for reviewers and tests (task 1.5). Local only.
--
-- Loaded by `pnpm db:seed:demo` (supabase db query --local). Never loaded by db reset and
-- never against a remote project. Run `pnpm db:seed` first (it creates the positions,
-- statuses, categories and so on this file refers to by name).
--
-- Safe to run any number of times: every insert is `on conflict do nothing` or guarded by
-- `where not exists`, so a second run adds nothing. Record IDs (INI-, COM-, ...) come from the
-- normal sequences, so they are assigned in insertion order the first time.
--
-- Demo people: emails are `seed.<role>@demo.sga.test`. The dev sign-in shortcut
-- (/dev/sign-in?email=...) accepts @demo.sga.test addresses that belong to active members.
-- The e2e cleanup (e2e/helpers/cleanup.ts) keeps every `seed.` address, so running the
-- end-to-end suite never removes this data.
--
-- Names are invented. Contact emails use example.test, which is reserved. Dates are set
-- explicitly on every row (seeds run as postgres and may supply backdated system columns).
-- Every date is relative to the day the seed runs: it was written for 30 October 2026, and
-- pg_temp.ts / pg_temp.dt move each literal by the days between then and today, so open work
-- stays overdue or due soon and "closed in period" stays non-zero whenever you load it.
-- Rows already present keep the dates they were first loaded with (re-run after db reset to
-- refresh).

begin;

create function pg_temp.ts(p_literal text) returns timestamptz language sql stable as
$$ select p_literal::timestamptz + (current_date - date '2026-10-30') * interval '1 day' $$;
create function pg_temp.dt(p_literal text) returns date language sql stable as
$$ select p_literal::date + (current_date - date '2026-10-30') $$;

-- ---------------------------------------------------------------------------------------
-- 1. Terms (default reporting period is the term containing today)
-- ---------------------------------------------------------------------------------------

-- Two demo terms placed around today, so the default period (the term containing today) always
-- has data. Rows have fixed ids; each run moves them to stay current (moved out of the way
-- first, because terms may not overlap), and names follow the dates.
-- Terms from the first version of this seed (fixed dates) make way for the relative ones.
delete from public.terms where name in ('Spring 2026', 'Fall 2026');

insert into public.terms (id, name, starts_on, ends_on)
values
  (md5('demo-term:previous')::uuid, 'Demo previous term', date '2000-01-01', date '2000-04-01'),
  (md5('demo-term:current')::uuid, 'Demo current term', date '2000-06-01', date '2000-09-01')
on conflict (id) do nothing;

update public.terms
  set starts_on = date '2100-01-01' + (case when id = md5('demo-term:current')::uuid then 1000 else 0 end),
      ends_on = date '2100-04-01' + (case when id = md5('demo-term:current')::uuid then 1000 else 0 end)
  where id in (md5('demo-term:previous')::uuid, md5('demo-term:current')::uuid);

update public.terms t
  set starts_on = v.starts_on, ends_on = v.ends_on,
      name = case when extract(month from v.starts_on) >= 7 then 'Fall ' else 'Spring ' end
             || extract(year from v.starts_on)::int || ' (demo)'
from (values
  (md5('demo-term:previous')::uuid, current_date - 291, current_date - 175),
  (md5('demo-term:current')::uuid, current_date - 67, current_date + 49)
) as v(id, starts_on, ends_on)
where t.id = v.id;

-- ---------------------------------------------------------------------------------------
-- 2. People: 14 active demo members (one per position) and one invitation
-- ---------------------------------------------------------------------------------------

create temp table demo_people on commit drop as
select
  v.k,
  md5('demo-mem:' || v.k)::uuid as member_id,
  md5('demo-auth:' || v.k)::uuid as auth_id,
  v.email,
  v.full_name,
  v.status,
  v.created_at,
  v.position_name,
  v.committee_name,
  v.class_year
from (values
  (1, 'seed.president@demo.sga.test', 'Avery Quinn', 'active', pg_temp.ts('2026-08-17 10:00:00-04'), 'President', null::text, null::int),
  (2, 'seed.vp@demo.sga.test', 'Jordan Reyes', 'active', pg_temp.ts('2026-08-17 10:05:00-04'), 'Vice President (Exec VP)', null, null),
  (3, 'seed.pots@demo.sga.test', 'Sam Okafor', 'active', pg_temp.ts('2026-08-17 10:10:00-04'), 'President of the Senate (POTS)', null, null),
  (4, 'seed.treasurer@demo.sga.test', 'Lena Park', 'active', pg_temp.ts('2026-08-24 09:00:00-04'), 'Treasurer', null, null),
  (5, 'seed.comms@demo.sga.test', 'Eli Marsh', 'active', pg_temp.ts('2026-08-24 09:05:00-04'), 'Director of Communications', null, null),
  (6, 'seed.chair.academic@demo.sga.test', 'Noor Haddad', 'active', pg_temp.ts('2026-08-24 09:10:00-04'), 'Committee Chair', 'Academic Affairs', null),
  (7, 'seed.vicechair.services@demo.sga.test', 'Caleb Brooks', 'active', pg_temp.ts('2026-08-24 09:15:00-04'), 'Committee Vice Chair', 'Student Services', null),
  (8, 'seed.chair.finance@demo.sga.test', 'Rosa Delgado', 'active', pg_temp.ts('2026-08-24 09:20:00-04'), 'Committee Chair', 'Finance', null),
  (9, 'seed.chair.civic@demo.sga.test', 'Tomas Berg', 'active', pg_temp.ts('2026-08-24 09:25:00-04'), 'Committee Chair', 'Civic Engagement', null),
  (10, 'seed.senator.class@demo.sga.test', 'Tessa Lindqvist', 'active', pg_temp.ts('2026-08-24 09:30:00-04'), 'Class of YYYY Senator', null, 2028),
  (11, 'seed.senator.ksas@demo.sga.test', 'Marcus Bell', 'active', pg_temp.ts('2026-08-24 09:35:00-04'), 'KSAS Senator', null, null),
  (12, 'seed.senator.rso@demo.sga.test', 'Yuki Tanaka', 'active', pg_temp.ts('2026-08-24 09:40:00-04'), 'RSO Senator', null, null),
  (13, 'seed.advisor@demo.sga.test', 'Helen Ward', 'active', pg_temp.ts('2026-08-24 09:45:00-04'), 'SGA Advisor', null, null),
  (14, 'seed.leed@demo.sga.test', 'Grant Osei', 'active', pg_temp.ts('2026-08-24 09:50:00-04'), 'LEED Director', null, null),
  (15, 'seed.invitee@demo.sga.test', 'Dana Whitfield', 'invited', pg_temp.ts('2026-10-20 09:00:00-04'), 'Caucus Senator', null, null)
) as v(k, email, full_name, status, created_at, position_name, committee_name, class_year);

-- Auth accounts for the active members, so the dev shortcut can start a session (it mints a
-- magic link for an existing user). Empty token columns match what GoTrue writes itself.
insert into auth.users (
  id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change
)
select p.auth_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p.email,
  p.created_at, '{"provider": "email", "providers": ["email"]}'::jsonb,
  jsonb_build_object('full_name', p.full_name), p.created_at, p.created_at, '', '', '', ''
from demo_people p
where p.status = 'active'
on conflict (id) do nothing;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select p.auth_id::text, p.auth_id,
  jsonb_build_object('sub', p.auth_id::text, 'email', p.email, 'email_verified', true),
  'email', p.created_at, p.created_at, p.created_at
from demo_people p
where p.status = 'active'
on conflict do nothing;

insert into public.members (id, user_id, email, full_name, status, profile_confirmed_at, activated_at, created_at, updated_at)
select p.member_id,
  case when p.status = 'active' then p.auth_id end,
  p.email, p.full_name, p.status::public.member_status,
  case when p.status = 'active' then p.created_at + interval '2 days' end,
  case when p.status = 'active' then p.created_at + interval '2 days' end,
  p.created_at, p.created_at
from demo_people p
on conflict (id) do nothing;

insert into public.member_positions (id, member_id, position_id, committee_id, class_year, assigned_at, created_at)
select md5('demo-mp:' || p.k)::uuid, p.member_id,
  (select pos.id from public.positions pos where pos.name = p.position_name),
  (select c.id from public.committees c where c.name = p.committee_name),
  p.class_year, p.created_at, p.created_at
from demo_people p
on conflict do nothing;

insert into public.invitations (id, member_id, email, token_hash, expires_at, last_sent_at, send_count, created_at)
select md5('demo-inv:' || p.k)::uuid, p.member_id, p.email, md5('demo-invitation-token'),
  pg_temp.ts('2026-11-13 00:00:00-05'), p.created_at, 1, p.created_at
from demo_people p
where p.status = 'invited'
on conflict do nothing;

-- ---------------------------------------------------------------------------------------
-- 3. Departments and offices (30) and contacts (60)
-- ---------------------------------------------------------------------------------------

insert into public.departments (id, name, kind, subject_areas, description, location, created_at, updated_at)
select md5('demo-dep:' || d.o)::uuid, d.name, d.kind::public.department_kind,
  array[(array['Dining', 'Health', 'Academics', 'Housing', 'Safety', 'Finance', 'Sustainability', 'Events', 'Advocacy', 'Transit'])[(d.o % 10) + 1]],
  'Demo record for planning and outreach.', 'Demo location',
  pg_temp.ts('2026-01-15 09:00:00-05') + make_interval(days => d.o::int),
  pg_temp.ts('2026-01-15 09:00:00-05') + make_interval(days => d.o::int)
from unnest(
  array[
    'Dining Services', 'Office of the Registrar', 'Student Health and Wellness',
    'Office of the Dean of Students', 'Office of Student Life', 'Office of Financial Aid',
    'Residential Life', 'Campus Safety and Security', 'Career Development Center',
    'Office of Global Engagement', 'Recreation and Wellness Center', 'Office of Sustainability',
    'Transportation and Parking', 'Facilities Management', 'Accessibility Resources',
    'Library Services', 'Information Technology Services', 'Office of Alumni Relations',
    'Office of Multicultural Affairs', 'Office of Undergraduate Admissions', 'Bursar Office',
    'Office of International Services', 'Veterans Services', 'Campus Ministries',
    'Campus Radio Collective', 'Undergraduate Debate Union', 'Pre-Health Society',
    'Downtown Business Alliance', 'City Transit Authority', 'Local Food Bank Partner'
  ],
  array[
    'department', 'office', 'department',
    'office', 'office', 'office',
    'department', 'department', 'office',
    'office', 'department', 'office',
    'department', 'department', 'office',
    'department', 'department', 'office',
    'office', 'office', 'office',
    'office', 'office', 'other',
    'student_organization', 'student_organization', 'student_organization',
    'external_organization', 'external_organization', 'external_organization'
  ]
) with ordinality as d(name, kind, o)
on conflict do nothing;

insert into public.contacts (id, full_name, title, department_id, email, office_location, subject_areas, notes, created_at, updated_at)
select md5('demo-con:' || c.n)::uuid,
  c.full_name, c.title,
  md5('demo-dep:' || ((c.n - 1) % 30 + 1))::uuid,
  lower(replace(c.full_name, ' ', '.')) || c.n || '@example.test',
  'Demo office, room ' || (100 + c.n),
  array[(array['Dining', 'Health', 'Academics', 'Housing', 'Safety', 'Finance', 'Sustainability', 'Events', 'Advocacy', 'Transit'])[(c.n % 10) + 1]],
  'Demo contact.',
  pg_temp.ts('2026-01-20 09:00:00-05') + make_interval(days => c.n),
  pg_temp.ts('2026-01-20 09:00:00-05') + make_interval(days => c.n)
from (
  select n,
    (array['Ada', 'Ben', 'Carmen', 'Dev', 'Elena', 'Felix', 'Grace', 'Hiro', 'Isla', 'Jamal',
           'Keira', 'Leo', 'Maya', 'Nate', 'Olivia', 'Priya', 'Quinn', 'Ravi', 'Sofia', 'Theo'])[((n * 3) % 20) + 1]
      || ' '
      || (array['Abbott', 'Brandt', 'Castillo', 'Dunmore', 'Ellison', 'Fairchild', 'Gallo', 'Holm', 'Ibarra', 'Jensen',
           'Kowalski', 'Lindahl', 'Moreau', 'Nakamura', 'Oduya', 'Pereira', 'Quarles', 'Rademaker', 'Sato', 'Thorne'])[((n * 7) % 20) + 1]
      as full_name,
    (array['Director', 'Coordinator', 'Associate Director', 'Manager', 'Advisor'])[(n % 5) + 1] as title
  from generate_series(1, 60) as n
) c
on conflict do nothing;

-- Relationship owners: liaisons for three departments and one contact.
insert into public.relationship_owners (id, member_id, department_id, contact_id, role_label, assigned_at, created_at)
values
  (md5('demo-rel:1')::uuid, md5('demo-mem:11')::uuid, md5('demo-dep:1')::uuid, null, 'Departmental liaison', pg_temp.ts('2026-08-24 09:00:00-04'), pg_temp.ts('2026-08-24 09:00:00-04')),
  (md5('demo-rel:2')::uuid, md5('demo-mem:10')::uuid, md5('demo-dep:2')::uuid, null, 'Departmental liaison', pg_temp.ts('2026-08-24 09:00:00-04'), pg_temp.ts('2026-08-24 09:00:00-04')),
  (md5('demo-rel:3')::uuid, md5('demo-mem:12')::uuid, md5('demo-dep:3')::uuid, null, 'Departmental liaison', pg_temp.ts('2026-08-24 09:00:00-04'), pg_temp.ts('2026-08-24 09:00:00-04')),
  (md5('demo-rel:4')::uuid, md5('demo-mem:6')::uuid, null, md5('demo-con:1')::uuid, 'Contact owner', pg_temp.ts('2026-08-24 09:00:00-04'), pg_temp.ts('2026-08-24 09:00:00-04'))
on conflict do nothing;

insert into public.committee_memberships (id, committee_id, member_id, joined_at, created_at)
select md5('demo-cm:' || x.k)::uuid,
  (select c.id from public.committees c where c.name = x.committee_name),
  md5('demo-mem:' || x.member_key)::uuid,
  pg_temp.ts('2026-08-24 09:00:00-04'), pg_temp.ts('2026-08-24 09:00:00-04')
from (values
  (1, 'Student Services', 10),
  (2, 'Academic Affairs', 11),
  (3, 'Civic Engagement', 12),
  (4, 'Finance', 10)
) as x(k, committee_name, member_key)
on conflict do nothing;

-- ---------------------------------------------------------------------------------------
-- 4. Initiatives (40): every status, owners, progress updates, blockers, overdue updates
-- ---------------------------------------------------------------------------------------
-- Statuses: 1-5 Proposed, 6-10 Planned, 11-18 In Progress, 19-24 Requires Attention,
-- 25-27 On Hold, 28-36 Completed, 37-40 Abandoned / Discontinued.
-- Initiative 5 has no lead (the "without owners" metric). Initiatives n%4 = 0 that are open
-- have no progress update since 18 September, so they are overdue (D6, 14 days).

create temp table demo_ini on commit drop as
select
  s.*,
  case when s.is_closed then s.closed_day_at end as closed_at,
  case when s.is_closed then s.closed_day_at - interval '1 day'
       when s.n % 4 = 0 then pg_temp.ts('2026-09-18 12:00:00-04')
       else pg_temp.ts('2026-10-22 12:00:00-04') end as last_update_at
from (
  select
    b.*,
    b.status_label in ('Completed', 'Abandoned / Discontinued') as is_closed,
    case when b.status_label in ('Completed', 'Abandoned / Discontinued')
      then pg_temp.ts('2026-09-01 15:00:00-04') + make_interval(days => (b.n * 3) % 50) end as closed_day_at
  from (
    select
      n,
      md5('demo-ini:' || n)::uuid as id,
      (array[
        'Late-night shuttle extension', 'Dining hall allergen labels', 'Textbook rental pilot',
        'Study space booking app', 'Winter break housing options', 'Student ID printing kiosks',
        'Campus bike share feasibility', 'Mental health week planning', 'Free menstrual products in restrooms',
        'Veterans lounge refresh', 'Friday open-air market', 'Accessible route mapping',
        'Club fair redesign', 'Sustainability pledge for organizations', 'Emergency alert text opt-in',
        'First-year orientation check-ins', 'Late library hours pilot', 'Campus printing cost review',
        'Meal swipe rollover', 'Shared group study rooms'
      ])[((n - 1) % 20) + 1] || case when n > 20 then ' (phase two)' else '' end as title,
      md5('demo-mem:' || (array[1, 4, 5, 6, 7, 8, 9, 10, 11, 12])[(n % 10) + 1])::uuid as originator_id,
      (array['Academic Affairs', 'Student Services', 'Civic Engagement', 'Internal Affairs',
             'Health, Safety, and Sustainability', 'Committee on Student Organizations', 'Finance', 'Other'])[((n - 1) % 8) + 1] as category_label,
      case when n <= 5 then 'Proposed' when n <= 10 then 'Planned' when n <= 18 then 'In Progress'
           when n <= 24 then 'Requires Attention' when n <= 27 then 'On Hold' when n <= 36 then 'Completed'
           else 'Abandoned / Discontinued' end as status_label,
      pg_temp.dt('2026-02-02') + ((n * 7) % 150) as created_day
    from generate_series(1, 40) as n
  ) b
) s;

-- Derived columns that depend on other derived columns sit in the outer select above.
-- The remaining per-initiative fields are computed here so the insert stays readable.
create temp table demo_ini_full on commit drop as
select
  i.*,
  (i.created_day::text || ' 10:00:00-05')::timestamptz as created_at,
  case when i.n % 3 <> 0 then i.created_day + 14 end as start_date,
  case when i.n % 5 = 0 then pg_temp.dt('2026-10-15') else i.created_day + 180 end as target_date,
  case when i.status_label = 'Completed' then 'Successful' when i.status_label = 'Abandoned / Discontinued'
       then (case when i.n = 37 then 'Useful outcome despite discontinuing' else 'Not successful' end) end as outcome_label,
  case when i.is_closed then
       (case when i.status_label = 'Completed'
          then 'Delivered the core change; the remaining steps went to the handoff notes.'
          else 'Stopped after the partner office declined the proposal. The reason is recorded here.' end)
  end as outcome_explanation,
  case when i.is_closed then 'Demo lessons: schedule the partner review earlier.' end as lessons_learned,
  case when not i.is_closed then
       (array['Met with the partner office; drafting the proposal.',
              'Waiting on a budget estimate from Finance.',
              'Pilot scheduled for next month.'])[(i.n % 3) + 1] end as progress_summary,
  case when i.n = 5 then null else (array[6, 7, 8, 9, 10, 11, 12, 5, 4, 2])[(i.n % 10) + 1] end as lead_key,
  case when i.n % 2 = 0 then (array[3, 13, 6, 7, 8, 9, 10, 11, 12])[(i.n % 9) + 1] end as supporter_key
from demo_ini i;

insert into public.initiatives (
  id, title, description, originating_member_id, category_id, status_id, progress_summary,
  start_date, target_date, outcome_id, outcome_explanation, lessons_learned,
  created_at, updated_at, status_changed_at, closed_at, last_update_at
)
select
  i.id, i.title,
  'Demo initiative. Goal: a clear decision on this proposal by the end of the term, with the owner, the partner office and the next step recorded.',
  i.originator_id,
  (select c.id from public.categories c where c.label = i.category_label),
  (select s.id from public.initiative_statuses s where s.label = i.status_label),
  i.progress_summary, i.start_date, i.target_date,
  (select o.id from public.outcomes o where o.label = i.outcome_label),
  i.outcome_explanation, i.lessons_learned,
  i.created_at,
  coalesce(i.closed_at, i.last_update_at),
  coalesce(i.closed_at, i.created_at + interval '10 days'),
  i.closed_at,
  i.last_update_at
from demo_ini_full i
on conflict (id) do nothing;

insert into public.initiative_owners (id, initiative_id, role, member_id, committee_id, created_at)
select md5('demo-own-lead:' || i.n)::uuid, i.id, 'lead'::public.owner_role, md5('demo-mem:' || i.lead_key)::uuid, null::uuid, i.created_at
from demo_ini_full i
where i.lead_key is not null
union all
select md5('demo-own-sup:' || i.n)::uuid, i.id, 'supporter'::public.owner_role, md5('demo-mem:' || i.supporter_key)::uuid, null::uuid, i.created_at
from demo_ini_full i
where i.supporter_key is not null
union all
select md5('demo-own-com:' || i.n)::uuid, i.id, 'supporter'::public.owner_role, null::uuid,
  (select c.id from public.committees c where c.name = i.category_label), i.created_at
from demo_ini_full i
where i.n % 3 = 0 and i.category_label <> 'Other'
on conflict do nothing;

insert into public.progress_updates (id, initiative_id, author_id, body, created_at)
select md5('demo-upd:' || i.n || ':' || k.k)::uuid, i.id,
  md5('demo-mem:' || coalesce(i.lead_key, 2))::uuid,
  'Demo update: ' || coalesce(i.progress_summary, 'closed out; see the outcome and handoff notes.'),
  greatest(i.created_at, i.last_update_at - make_interval(days => (k.k - 1) * 9))
from demo_ini_full i
cross join generate_series(1, 2) as k(k)
on conflict (id) do nothing;

insert into public.blockers (id, initiative_id, description, support_needed, needs_leadership_attention, raised_at, resolved_at, resolution_note, updated_at)
select md5('demo-blk:' || i.n)::uuid, i.id,
  'Demo blocker: the partner office has not confirmed space or budget.',
  'A decision on the budget line from Finance',
  i.n between 19 and 21,
  i.last_update_at - interval '3 days', null, null,
  i.last_update_at - interval '3 days'
from demo_ini_full i
where i.n between 19 and 24
union all
select md5('demo-blk:' || i.n)::uuid, i.id,
  'Demo blocker (resolved): a scheduling conflict with finals week.',
  null, false,
  i.created_at + interval '20 days', i.created_at + interval '30 days', 'Moved the session after finals.',
  i.created_at + interval '30 days'
from demo_ini_full i
where i.n in (12, 14)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------------------
-- 5. Communications (120), responses, commitments, participants and links
-- ---------------------------------------------------------------------------------------
-- Status by n % 6: 0-1 Awaiting response, 2 Responded, 3 Follow-up needed, 4-5 Closed.
-- Occurrences run from 3 August to the present (local clock in the demo).

create temp table demo_com on commit drop as
select
  s.*,
  case when s.status_label = 'Closed' then s.occurred_at + interval '6 days' end as closed_at,
  case when s.status_label = 'Closed' then (case when s.n % 2 = 0 then 'Resolved' else 'Information received' end) end as outcome,
  case when s.status_label = 'Closed' then 'Closed after the office confirmed the answer.' end as closure_notes
from (
  select
    n,
    md5('demo-com:' || n)::uuid as id,
    md5('demo-con:' || ((n * 7) % 60 + 1))::uuid as contact_id,
    md5('demo-mem:' || (array[1, 4, 5, 6, 7, 8, 9, 10, 11, 12])[(n % 10) + 1])::uuid as responsible_id,
    (array['Late-night shuttle schedule', 'Dining hours during finals', 'Club fair table placement',
           'Room booking for orientation', 'Accessible route signage', 'Textbook rental pilot',
           'Free printing credits', 'Winter break housing', 'Campus safety lighting',
           'Recycling bins in residence halls', 'Library hours during exams', 'Meal swipe rollover'])[(n % 12) + 1] as topic,
    case when n % 5 = 3 then 'Meeting' when n % 5 = 4 then 'Call' else 'Email' end as channel_label,
    case when n % 6 in (0, 1) then 'Awaiting response' when n % 6 = 2 then 'Responded'
         when n % 6 = 3 then 'Follow-up needed' else 'Closed' end as status_label,
    pg_temp.ts('2026-08-03 09:00:00-04') + make_interval(hours => (n * 53) % 2100) as occurred_at,
    case when n % 4 = 0 then 'Can the office confirm timing before the next meeting?' end as questions
  from generate_series(1, 120) as n
) s;

insert into public.communications (
  id, occurred_at, responsible_member_id, contact_id, channel_id, subject, summary, status_id,
  questions_raised, outcome, closure_notes, closed_at, created_at, updated_at
)
select
  c.id, c.occurred_at, c.responsible_id, c.contact_id,
  (select ch.id from public.communication_channels ch where ch.label = c.channel_label),
  c.topic,
  'Demo entry: ' || lower(c.topic) || '. Next steps were agreed and recorded with the responsible senator.',
  (select st.id from public.communication_statuses st where st.label = c.status_label),
  c.questions, c.outcome, c.closure_notes, c.closed_at,
  c.occurred_at, coalesce(c.closed_at, c.occurred_at)
from demo_com c
on conflict (id) do nothing;

insert into public.communication_responses (id, communication_id, received_at, responder_contact_id, summary, created_at, updated_at)
select md5('demo-resp:' || c.n)::uuid, c.id, c.occurred_at + interval '2 days', c.contact_id,
  'Demo response: the office replied with the details that were requested.',
  c.occurred_at + interval '2 days', c.occurred_at + interval '2 days'
from demo_com c
where c.status_label in ('Responded', 'Follow-up needed')
on conflict (id) do nothing;

insert into public.communication_commitments (id, communication_id, party, description, due_date, status, resolved_at, created_at, updated_at)
select md5('demo-commit:' || c.n)::uuid, c.id,
  (case when c.n % 6 = 3 then 'sga' else 'external' end)::public.commitment_party,
  case when c.n % 6 = 3 then 'Send the revised plan to the office' else 'Office to confirm the room booking' end,
  c.occurred_at::date + (case when c.n % 6 = 3 then 7 else 5 end),
  (case when c.n % 6 = 3 then 'open' else 'fulfilled' end)::public.commitment_status,
  case when c.n % 6 = 3 then null else c.occurred_at + interval '4 days' end,
  c.occurred_at, c.occurred_at
from demo_com c
where c.n % 6 in (2, 3)
on conflict (id) do nothing;

insert into public.communication_participants (communication_id, member_id, added_at)
select c.id, md5('demo-mem:' || (array[5, 6, 7, 8, 9, 10, 11, 12])[(c.n % 8) + 1])::uuid, c.occurred_at
from demo_com c
where c.n % 3 = 0
on conflict do nothing;

-- ---------------------------------------------------------------------------------------
-- 6. Tasks (follow-ups): 10 overdue, 6 upcoming, 8 done
-- ---------------------------------------------------------------------------------------

insert into public.tasks (id, title, details, owner_id, due_date, status, initiative_id, communication_id, closed_at, closed_by, created_at, updated_at)
select md5('demo-tsk:' || t.n)::uuid, t.title, 'Demo follow-up task.', t.owner_id, t.due_date, t.status::public.task_status,
  t.initiative_id, t.communication_id,
  case when t.status = 'done' then (t.due_date + time '12:00') at time zone 'America/New_York' end,
  case when t.status = 'done' then t.owner_id end,
  (t.due_date - 14)::timestamp at time zone 'America/New_York',
  (t.due_date - 14)::timestamp at time zone 'America/New_York'
from (
  select
    n,
    (array['Send the follow-up note', 'Confirm the room booking', 'Draft the budget request',
           'Check with the partner office', 'Update the initiative timeline', 'Book the info table',
           'Collect survey responses', 'Prepare the Senate briefing'])[(n % 8) + 1] as title,
    md5('demo-mem:' || (array[6, 7, 8, 9, 10, 11, 12, 5, 4, 2])[(n % 10) + 1])::uuid as owner_id,
    case when n <= 10 then pg_temp.dt('2026-09-18') + n * 3
         when n <= 16 then pg_temp.dt('2026-11-02') + (n - 11) * 4
         else pg_temp.dt('2026-10-01') + (n - 17) * 2 end as due_date,
    case when n <= 16 then 'open' else 'done' end as status,
    case when n % 2 = 0 then md5('demo-ini:' || ((n % 40) + 1))::uuid end as initiative_id,
    case when n % 3 = 0 then md5('demo-com:' || ((n * 5) % 120 + 1))::uuid end as communication_id
  from generate_series(1, 24) as n
) t
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------------------
-- 7. Decisions, documents and links between records
-- ---------------------------------------------------------------------------------------

insert into public.decisions (id, title, decided_on, decided_by, description, created_at, updated_at)
select md5('demo-dec:' || d.n)::uuid, d.title, d.decided_on, d.decided_by, 'Demo decision record.',
  d.decided_on::timestamp at time zone 'America/New_York',
  d.decided_on::timestamp at time zone 'America/New_York'
from (values
  (1, 'Pilot the late-night shuttle extension', pg_temp.dt('2026-08-26'), 'Senate vote, 18-3'),
  (2, 'Fund the textbook rental pilot', pg_temp.dt('2026-09-02'), 'Finance Committee recommendation, adopted'),
  (3, 'Adopt the allergen label standard', pg_temp.dt('2026-09-16'), 'Senate vote, 21-1'),
  (4, 'Pause the bike share study', pg_temp.dt('2026-10-07'), 'Executive decision'),
  (5, 'Endorse the study space app', pg_temp.dt('2026-10-21'), 'Senate vote, 16-4'),
  (6, 'Approve the club fair redesign', pg_temp.dt('2026-10-28'), 'Executive decision')
) as d(n, title, decided_on, decided_by)
on conflict (id) do nothing;

insert into public.documents (id, title, kind, url, created_at, updated_at)
values
  (md5('demo-doc:1')::uuid, 'Partner office proposal (demo link)', 'link', 'https://example.test/demo/proposal', pg_temp.ts('2026-09-10 09:00:00-04'), pg_temp.ts('2026-09-10 09:00:00-04')),
  (md5('demo-doc:2')::uuid, 'Budget estimate (demo link)', 'link', 'https://example.test/demo/budget', pg_temp.ts('2026-09-20 09:00:00-04'), pg_temp.ts('2026-09-20 09:00:00-04')),
  (md5('demo-doc:3')::uuid, 'Accessibility checklist (demo link)', 'link', 'https://example.test/demo/checklist', pg_temp.ts('2026-10-01 09:00:00-04'), pg_temp.ts('2026-10-01 09:00:00-04'))
on conflict (id) do nothing;

-- Canonical order: initiative < communication < decision < document (record_type enum order).
insert into public.record_links (a_type, a_id, b_type, b_id, note, created_at)
select 'initiative'::public.record_type, md5('demo-ini:' || ((c.n / 5) % 40 + 1))::uuid, 'communication'::public.record_type, c.id, 'Demo link',
  c.occurred_at
from demo_com c
where c.n % 5 = 0
on conflict do nothing;

insert into public.record_links (a_type, a_id, b_type, b_id, note, created_at)
select 'initiative'::public.record_type, md5('demo-ini:' || (d.n * 6))::uuid, 'decision'::public.record_type, md5('demo-dec:' || d.n)::uuid, 'Demo link',
  pg_temp.ts('2026-09-01 09:00:00-04')
from generate_series(1, 6) as d(n)
on conflict do nothing;

insert into public.record_links (a_type, a_id, b_type, b_id, note, created_at)
select 'initiative'::public.record_type, md5('demo-ini:' || l.ini)::uuid, 'document'::public.record_type, md5('demo-doc:' || l.doc)::uuid, 'Demo link',
  pg_temp.ts('2026-09-10 09:00:00-04')
from (values (28, 1), (12, 2), (19, 3)) as l(ini, doc)
on conflict do nothing;

-- ---------------------------------------------------------------------------------------
-- 8. Finance requests (task 11.5): 12 requests in every status, 1-4 actions each. Open
--    requests include overdue ones (due before today) and stalled ones (in their status for
--    the default 14 days or more). Amounts are integer cents. SGA contacts are demo members
--    holding finance access; RSO names and emails are invented (rso_email uses example.test).
--    Actions carry no status change, so each request's status and status_changed_at are set
--    here directly (a status change through an action would stamp now()).
-- ---------------------------------------------------------------------------------------

create temp table demo_fin on commit drop as
select
  v.n,
  md5('demo-fin:' || v.n)::uuid as id,
  v.title,
  v.kind::public.finance_status_kind as kind,
  v.requested_cents,
  v.approved_cents,
  pg_temp.dt(v.due) as due_date,
  pg_temp.ts(v.status_changed || ' 09:00:00-04') as status_changed_at,
  pg_temp.ts(v.created || ' 09:00:00-04') as created_at,
  case when v.closed is not null then pg_temp.ts(v.closed || ' 09:00:00-04') end as closed_at,
  v.contact_k,
  v.rso_name,
  v.rso_email,
  v.po,
  v.outcome
from (values
  (1,  'Spring showcase printing',               'requested',  85000,  null::int,  '2026-10-22', '2026-10-09', '2026-10-07', null::text, 8, 'Filipino Student Association', 'fsa@example.test',       null::text,     null::text),
  (2,  'Lantern Night sound equipment rental',   'in_review',  320000, null::int,  '2026-11-12', '2026-10-27', '2026-10-20', null::text, 4, 'Hopkins Music Collective', 'music@example.test',     null::text,     null::text),
  (3,  'Cultural Night catering deposit',        'in_review',  150000, null::int,  '2026-10-18', '2026-10-08', '2026-10-03', null::text, 8, 'Hopkins Cultural Council', 'cultural@example.test',   null::text,     null::text),
  (4,  'Study-abroad fair banners',              'approved',   125000, 120000,     '2026-11-06', '2026-10-29', '2026-10-14', null::text, 4, 'Global Scholars Network', 'gsn@example.test',         'PO-2026-0455', null::text),
  (5,  'Robotics club travel to regional meet',  'approved',   60000,  60000,      '2026-10-26', '2026-10-18', '2026-10-10', null::text, 2, 'Blue Jay Robotics', 'robotics@example.test',       'PO-2026-0431', null::text),
  (6,  'Charity 5K timing equipment',            'paid',       45000,  45000,      '2026-10-21', '2026-10-21', '2026-10-05', '2026-10-21', 4, 'Hopkins Running Club', 'run@example.test',         'PO-2026-0412', 'Paid by check 1182. Receipt filed with the invoice.'),
  (7,  'Club fair tent rental',                  'paid',       210000, 200000,     '2026-10-28', '2026-10-28', '2026-09-29', '2026-10-28', 8, 'Student Activities Board', 'sab@example.test',        'PO-2026-0398', 'Approved at $2,000 after the vendor cut the second tent from the order.'),
  (8,  'Sushi night ingredient purchase',        'denied',     90000,  null::int,  '2026-10-10', '2026-10-15', '2026-10-02', '2026-10-15', 8, 'Asian Student Union', 'asu@example.test',          null::text,     'Outside the guidelines for one-off purchases. The RSO may resubmit with an itemized budget.'),
  (9,  'Pottery workshop supplies',              'withdrawn',  30000,  null::int,  '2026-10-16', '2026-10-12', '2026-10-08', '2026-10-12', 4, 'Hopkins Arts Collective', 'arts@example.test',         null::text,     'The RSO withdrew the request after the workshop moved to spring.'),
  (10, 'Mental health week speaker honorarium',  'requested',  55000,  null::int,  '2026-11-20', '2026-10-29', '2026-10-29', null::text, 2, 'Peer Support Circle', 'peer@example.test',           null::text,     null::text),
  (11, 'Hackathon prize budget',                 'in_review',  75000,  null::int,  '2026-10-25', '2026-10-28', '2026-10-17', null::text, 1, 'Hopkins Hackers', 'hackers@example.test',        null::text,     null::text),
  (12, 'Volunteer shirts for service day',       'requested',  40000,  null::int,  '2026-11-30', '2026-10-14', '2026-10-14', null::text, 8, 'Hopkins Serves', 'serves@example.test',          null::text,     null::text)
) as v(n, title, kind, requested_cents, approved_cents, due, status_changed, created, closed, contact_k, rso_name, rso_email, po, outcome);

insert into public.finance_requests (
  id, title, description, requested_amount_cents, approved_amount_cents, status_id, outcome_note,
  po_invoice_number, due_date, sga_contact_member_id, rso_name, rso_email,
  status_changed_at, closed_at, created_at, updated_at
)
select f.id, f.title, 'Demo request for ' || f.title || '.', f.requested_cents, f.approved_cents,
  (select s.id from public.finance_statuses s where s.kind = f.kind and not s.is_archived order by s.sort_order limit 1),
  f.outcome, f.po, f.due_date, md5('demo-mem:' || f.contact_k)::uuid, f.rso_name, f.rso_email,
  f.status_changed_at, f.closed_at, f.created_at, f.status_changed_at
from demo_fin f
on conflict (id) do nothing;

-- Actions: (request n, action k, day, member k, note). Dated, with no status change.
insert into public.finance_actions (id, finance_request_id, occurred_on, member_id, note, created_at, updated_at)
select md5('demo-fin-act:' || a.n || ':' || a.k)::uuid, md5('demo-fin:' || a.n)::uuid,
  pg_temp.dt(a.occurred), md5('demo-mem:' || a.member_k)::uuid, a.note,
  pg_temp.ts(a.occurred || ' 10:00:00-04'), pg_temp.ts(a.occurred || ' 10:00:00-04')
from (values
  (1, 1, '2026-10-07', 8, 'Request received. The RSO sent the printing quote.'),
  (1, 2, '2026-10-09', 8, 'Asked the RSO for a second printing quote.'),
  (2, 1, '2026-10-20', 4, 'Request received with the sound vendor quote.'),
  (2, 2, '2026-10-23', 4, 'Asked the vendor to confirm the rental dates.'),
  (2, 3, '2026-10-27', 4, 'Rental dates confirmed. Moved to review.'),
  (3, 1, '2026-10-03', 8, 'Request received.'),
  (3, 2, '2026-10-06', 8, 'Sent the catering contract to the RSO.'),
  (3, 3, '2026-10-08', 8, 'Waiting on the signed contract.'),
  (4, 1, '2026-10-14', 4, 'Request received.'),
  (4, 2, '2026-10-22', 4, 'Approved at $1,200. The banner vendor was confirmed.'),
  (4, 3, '2026-10-29', 4, 'PO issued and the RSO notified.'),
  (5, 1, '2026-10-10', 2, 'Request received with the travel budget.'),
  (5, 2, '2026-10-18', 2, 'Approved for the regional meet. PO pending.'),
  (5, 3, '2026-10-24', 2, 'Asked the RSO to send the signed PO.'),
  (6, 1, '2026-10-05', 4, 'Request received.'),
  (6, 2, '2026-10-12', 4, 'Confirmed the timing equipment quote.'),
  (6, 3, '2026-10-21', 4, 'Paid by check 1182.'),
  (7, 1, '2026-09-29', 8, 'Request received.'),
  (7, 2, '2026-10-06', 8, 'Asked the vendor to cut the second tent.'),
  (7, 3, '2026-10-20', 8, 'Revised quote received.'),
  (7, 4, '2026-10-28', 8, 'Approved at $2,000 and paid.'),
  (8, 1, '2026-10-02', 8, 'Request received.'),
  (8, 2, '2026-10-15', 8, 'Denied: outside the one-off purchase guidelines.'),
  (9, 1, '2026-10-08', 4, 'Request received.'),
  (9, 2, '2026-10-12', 4, 'The RSO withdrew the request.'),
  (10, 1, '2026-10-29', 2, 'Request received.'),
  (11, 1, '2026-10-17', 1, 'Request received with the prize list.'),
  (11, 2, '2026-10-28', 1, 'Asked the hackathon team for the vendor list.'),
  (12, 1, '2026-10-14', 8, 'Request received.')
) as a(n, k, occurred, member_k, note)
on conflict (id) do nothing;

commit;
