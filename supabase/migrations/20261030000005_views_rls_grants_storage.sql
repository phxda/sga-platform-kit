-- 14. Shared views (security_invoker: the caller's RLS applies to every underlying table)
-- -------------------------------------------------------------------------------------

-- Every position assignment with its display label ("Class of 2028 Senator",
-- "Committee Chair, Academic Affairs") and whether it is current.
create view public.member_position_details with (security_invoker = true) as
select
  mp.id,
  mp.member_id,
  mp.position_id,
  p.name as position_name,
  p.position_group,
  p.tier,
  p.committee_role,
  coalesce(mp.committee_id, p.committee_id) as committee_id,
  mp.class_year,
  mp.term_id,
  mp.assigned_at,
  mp.ended_at,
  (mp.assigned_at <= now() and (mp.ended_at is null or mp.ended_at > now())) as is_current,
  case
    when mp.class_year is not null then replace(p.name, 'YYYY', mp.class_year::text)
    when mp.committee_id is not null then p.name || ', ' || c.name
    else p.name
  end as label
from public.member_positions mp
join public.positions p on p.id = mp.position_id
left join public.committees c on c.id = mp.committee_id;

-- A member's committee affiliations over time: positions (chair, vice chair, Executive
-- positions) and roster memberships. Used by the committee filter and committee scopes.
create view public.member_affiliations with (security_invoker = true) as
select mp.member_id, coalesce(mp.committee_id, p.committee_id) as committee_id, 'position'::text as source,
       mp.id as source_id, mp.assigned_at as starts_at, mp.ended_at as ends_at
from public.member_positions mp
join public.positions p on p.id = mp.position_id
where coalesce(mp.committee_id, p.committee_id) is not null
union all
select cm.member_id, cm.committee_id, 'roster'::text, cm.id, cm.joined_at, cm.left_at
from public.committee_memberships cm;

-- The committees an initiative belongs to: its category's committee and any committee owner.
-- This one definition drives the committee filter, Committee Lead edit scope, request-update
-- scope and committee reports.
create view public.initiative_committees with (security_invoker = true) as
select i.id as initiative_id, cat.committee_id, 'category'::text as via
from public.initiatives i
join public.categories cat on cat.id = i.category_id
where cat.committee_id is not null
union all
select o.initiative_id, o.committee_id, o.role::text
from public.initiative_owners o
where o.committee_id is not null;

-- Links from both ends: "what is linked to record X" is one query.
create view public.record_links_both with (security_invoker = true) as
select l.id as link_id, l.a_type as record_type, l.a_id as record_id, l.b_type as linked_type, l.b_id as linked_id,
       l.note, l.created_by, l.created_at
from public.record_links l
union all
select l.id, l.b_type, l.b_id, l.a_type, l.a_id, l.note, l.created_by, l.created_at
from public.record_links l;

-- Last interaction and count per contact: the contact is the communication's individual or
-- is linked to it. Computed, so it is current the moment a communication is logged.
create view public.contact_activity with (security_invoker = true) as
select k.id as contact_id, max(x.occurred_at) as last_interaction_at, count(distinct x.communication_id) as communication_count
from public.contacts k
left join lateral (
  select c.id as communication_id, c.occurred_at from public.communications c where c.contact_id = k.id
  union
  select c.id, c.occurred_at
  from public.record_links_both l
  join public.communications c on c.id = l.linked_id
  where l.record_type = 'contact' and l.record_id = k.id and l.linked_type = 'communication'
) x on true
group by k.id;

create view public.department_activity with (security_invoker = true) as
select d.id as department_id, max(x.occurred_at) as last_interaction_at, count(distinct x.communication_id) as communication_count
from public.departments d
left join lateral (
  select c.id as communication_id, c.occurred_at from public.communications c where c.department_id = d.id
  union
  select c.id, c.occurred_at
  from public.record_links_both l
  join public.communications c on c.id = l.linked_id
  where l.record_type = 'department' and l.record_id = d.id and l.linked_type = 'communication'
) x on true
group by d.id;


-- -------------------------------------------------------------------------------------
-- 15. Row-Level Security: enabled on every table now; policies arrive in task 1.3.
--     Until then only the table owner and service_role can read or write.
-- -------------------------------------------------------------------------------------

alter table public.committees enable row level security;
alter table public.terms enable row level security;
alter table public.members enable row level security;
alter table public.positions enable row level security;
alter table public.member_positions enable row level security;
alter table public.committee_memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.settings enable row level security;
alter table public.escalation_recipient_positions enable row level security;
alter table public.initiative_statuses enable row level security;
alter table public.outcomes enable row level security;
alter table public.categories enable row level security;
alter table public.communication_channels enable row level security;
alter table public.communication_statuses enable row level security;
alter table public.custom_field_defs enable row level security;
alter table public.initiatives enable row level security;
alter table public.initiative_owners enable row level security;
alter table public.progress_updates enable row level security;
alter table public.blockers enable row level security;
alter table public.update_requests enable row level security;
alter table public.departments enable row level security;
alter table public.contacts enable row level security;
alter table public.relationship_owners enable row level security;
alter table public.communications enable row level security;
alter table public.communication_participants enable row level security;
alter table public.communication_responses enable row level security;
alter table public.communication_commitments enable row level security;
alter table public.tasks enable row level security;
alter table public.decisions enable row level security;
alter table public.documents enable row level security;
alter table public.record_links enable row level security;
alter table public.notebook_entries enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.calendar_feeds enable row level security;
alter table public.reminder_log enable row level security;
alter table public.saved_reports enable row level security;
alter table public.autofill_calls enable row level security;
alter table public.audit_log enable row level security;


-- -------------------------------------------------------------------------------------
-- 16. Grants. RLS decides which rows; grants decide which operations and columns.
--     Actor and system-maintained columns are left out of INSERT/UPDATE grants, so a
--     client can't spoof authorship or fake an update date. A new column needs a grant
--     in the same migration that adds it, or clients can't write it.
-- -------------------------------------------------------------------------------------

-- Anonymous visitors read nothing directly. Their only entry points are security definer
-- functions added later (sign-in check 1.4, public branding 1.4, calendar feed 5.4).
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
-- Future objects. PUBLIC's EXECUTE on functions is a global default, so it is revoked globally;
-- Supabase's per-schema defaults still grant authenticated and service_role.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema private grant execute on functions to authenticated, service_role;
-- New tables give authenticated SELECT only; every write grant is explicit, as below.
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from authenticated;

-- Signed-in users: read everything RLS allows; write only what is granted below.
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;

-- People and access (Leadership-only by RLS, except a member's own name).
grant insert (email, full_name, preferred_name) on public.members to authenticated;
grant update (full_name, preferred_name) on public.members to authenticated;
grant insert (name, position_group, tier, requires_committee, requires_class_year, committee_id, committee_role,
              description, sort_order, is_archived) on public.positions to authenticated;
grant update (name, position_group, tier, requires_committee, requires_class_year, committee_id, committee_role,
              description, sort_order, is_archived) on public.positions to authenticated;
grant insert (member_id, position_id, committee_id, class_year, term_id, assigned_at, ended_at)
  on public.member_positions to authenticated;
grant update (term_id, ended_at) on public.member_positions to authenticated;
grant insert (committee_id, member_id, joined_at) on public.committee_memberships to authenticated;
grant update (left_at) on public.committee_memberships to authenticated;
grant insert (member_id, email, token_hash, expires_at) on public.invitations to authenticated;
grant update (token_hash, expires_at, last_sent_at, send_count, revoked_at, revoked_by) on public.invitations to authenticated;
grant insert (name, slug, kind, description, sort_order, is_archived) on public.committees to authenticated;
grant update (name, slug, description, sort_order, is_archived) on public.committees to authenticated;
grant insert (name, starts_on, ends_on) on public.terms to authenticated;
grant update (name, starts_on, ends_on) on public.terms to authenticated;

-- Configuration (Leadership-only by RLS). Unused list entries may be deleted; FKs protect used ones.
grant update (time_zone, overdue_update_days, escalation_delay_days, due_soon_days, invitation_expiry_days,
              logo_path, autofill_enabled, autofill_monthly_limit, max_upload_mb) on public.settings to authenticated;
grant insert (position_id), delete on public.escalation_recipient_positions to authenticated;
grant insert (label, kind, description, sort_order, is_default, is_archived), delete on public.initiative_statuses to authenticated;
grant update (label, kind, description, sort_order, is_default, is_archived) on public.initiative_statuses to authenticated;
grant insert (label, description, sort_order, is_archived), delete on public.outcomes to authenticated;
grant update (label, description, sort_order, is_archived) on public.outcomes to authenticated;
grant insert (label, committee_id, description, sort_order, is_archived), delete on public.categories to authenticated;
grant update (label, committee_id, description, sort_order, is_archived) on public.categories to authenticated;
grant insert (label, kind, sort_order, is_default, is_archived), delete on public.communication_channels to authenticated;
grant update (label, kind, sort_order, is_default, is_archived) on public.communication_channels to authenticated;
grant insert (label, kind, sort_order, is_default, is_archived), delete on public.communication_statuses to authenticated;
grant update (label, kind, sort_order, is_default, is_archived) on public.communication_statuses to authenticated;
grant insert (entity, key, label, field_type, options, required, help_text, sort_order) on public.custom_field_defs to authenticated;
grant update (label, options, required, help_text, sort_order, is_archived) on public.custom_field_defs to authenticated;

-- Initiatives.
grant insert (title, description, originating_member_id, category_id, status_id, progress_summary, start_date,
              target_date, outcome_id, outcome_explanation, lessons_learned, handoff_notes, notes, custom_fields)
  on public.initiatives to authenticated;
grant update (title, description, originating_member_id, category_id, status_id, progress_summary, start_date,
              target_date, outcome_id, outcome_explanation, lessons_learned, handoff_notes, notes, custom_fields)
  on public.initiatives to authenticated;
grant insert (initiative_id, role, member_id, committee_id), delete on public.initiative_owners to authenticated;
grant update (role) on public.initiative_owners to authenticated;
grant insert (initiative_id, body, status_id) on public.progress_updates to authenticated;
grant update (body, edited_at) on public.progress_updates to authenticated;
grant insert (initiative_id, description, support_needed, needs_leadership_attention) on public.blockers to authenticated;
grant update (description, support_needed, needs_leadership_attention, resolved_at, resolution_note) on public.blockers to authenticated;
grant insert (initiative_id, message) on public.update_requests to authenticated;

-- Directory.
grant insert (name, kind, parent_id, description, website, email, phone, location, subject_areas, notes, custom_fields, is_archived)
  on public.departments to authenticated;
grant update (name, kind, parent_id, description, website, email, phone, location, subject_areas, notes, custom_fields, is_archived)
  on public.departments to authenticated;
grant insert (full_name, title, department_id, email, phone, office_location, other_contact_info, subject_areas, notes,
              custom_fields, is_archived) on public.contacts to authenticated;
grant update (full_name, title, department_id, email, phone, office_location, other_contact_info, subject_areas, notes,
              custom_fields, is_archived) on public.contacts to authenticated;
grant insert (member_id, department_id, contact_id, role_label, assigned_at) on public.relationship_owners to authenticated;
grant update (role_label, ended_at) on public.relationship_owners to authenticated;

-- Communications.
grant insert (occurred_at, responsible_member_id, contact_id, department_id, channel_id, subject, summary, status_id,
              questions_raised, source_url, outcome, closure_notes, custom_fields) on public.communications to authenticated;
grant update (occurred_at, responsible_member_id, contact_id, department_id, channel_id, subject, summary, status_id,
              questions_raised, source_url, outcome, closure_notes, custom_fields) on public.communications to authenticated;
grant insert (communication_id, member_id), delete on public.communication_participants to authenticated;
grant insert (communication_id, received_at, responder_contact_id, responder_name, summary) on public.communication_responses to authenticated;
grant update (received_at, responder_contact_id, responder_name, summary) on public.communication_responses to authenticated;
grant insert (communication_id, party, description, due_date, status) on public.communication_commitments to authenticated;
grant update (party, description, due_date, status) on public.communication_commitments to authenticated;

-- Tasks, decisions, documents, links.
grant insert (title, details, owner_id, due_date, status, initiative_id, communication_id) on public.tasks to authenticated;
grant update (title, details, owner_id, due_date, status, initiative_id, communication_id) on public.tasks to authenticated;
grant insert (title, decided_on, decided_by, description) on public.decisions to authenticated;
grant update (title, decided_on, decided_by, description) on public.decisions to authenticated;
grant insert (id, title, kind, storage_path, url, mime_type, size_bytes) on public.documents to authenticated;
grant update (title, is_archived) on public.documents to authenticated;
grant insert (a_type, a_id, b_type, b_id, note), delete on public.record_links to authenticated;

-- Personal workspace.
grant insert (visibility, title, body), delete on public.notebook_entries to authenticated;
grant update (visibility, title, body) on public.notebook_entries to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant insert (event, email_enabled), delete on public.notification_preferences to authenticated;
grant update (email_enabled) on public.notification_preferences to authenticated;
grant insert (name, description, definition), delete on public.saved_reports to authenticated;
grant update (name, description, definition) on public.saved_reports to authenticated;
grant insert (model, file_type, input_tokens, output_tokens, succeeded, error_code) on public.autofill_calls to authenticated;
-- calendar_feeds, reminder_log, audit_log: no client writes (security definer functions and triggers only).


-- -------------------------------------------------------------------------------------
-- 17. Storage buckets (policies on storage.objects arrive in task 1.3)
-- -------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('documents', 'documents', false, 52428800, array[
    'application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/heic',
    'text/plain', 'text/csv',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]),
  -- D8 logo: public so the sign-in page and emails can show it. No SVG (scripts).
  ('branding', 'branding', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
