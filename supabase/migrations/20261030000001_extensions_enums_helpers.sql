-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- 0. Extensions and schemas
-- -------------------------------------------------------------------------------------

create extension if not exists pg_trgm with schema extensions;
-- pgcrypto (digest for token hashes) ships enabled on Supabase in the extensions schema.
-- pg_cron and pg_net are enabled by task 5.2 when the job is scheduled.

-- Helpers that RLS policies and triggers call. Not exposed through the Data API
-- (config.toml exposes only public and graphql_public).
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;


-- -------------------------------------------------------------------------------------
-- 1. Enums (fixed sets that code depends on; configurable lists are tables, section 4)
-- -------------------------------------------------------------------------------------

-- D1: tiers, least to most access. Capabilities per tier live in src/lib/permissions.ts,
-- mirrored by SQL in task 1.3.
create type public.tier as enum ('viewer', 'executive', 'senator', 'committee_lead', 'leadership');
-- D1: position groups.
create type public.position_group as enum ('executive', 'senate_internal', 'senate_external', 'advisor');
create type public.committee_kind as enum ('standing', 'executive');
-- Marks the chair and vice chair positions so committee pages can label them.
create type public.committee_role as enum ('chair', 'vice_chair');
create type public.member_status as enum ('invited', 'active', 'deactivated');
-- Every configurable initiative status maps to exactly one kind. Metrics count by kind.
create type public.status_kind as enum ('proposed', 'planned', 'active', 'attention', 'paused', 'done', 'discontinued');
create type public.owner_role as enum ('lead', 'supporter');
create type public.task_status as enum ('open', 'done', 'cancelled');
create type public.channel_kind as enum ('email', 'meeting', 'call', 'other');
create type public.comm_status_kind as enum ('awaiting_response', 'responded', 'follow_up', 'closed');
create type public.commitment_party as enum ('sga', 'external');
create type public.commitment_status as enum ('open', 'fulfilled', 'dropped');
create type public.department_kind as enum ('department', 'office', 'student_organization', 'external_organization', 'other');
-- Record types that can be linked to each other (task 3.4).
create type public.record_type as enum ('initiative', 'communication', 'decision', 'document', 'contact', 'department');
create type public.document_kind as enum ('file', 'link');
create type public.notebook_visibility as enum ('personal', 'shared');
create type public.notification_event as enum (
  'initiative_assigned', 'task_assigned', 'update_requested', 'task_due_soon', 'task_overdue',
  'initiative_update_overdue', 'initiative_status_changed', 'escalated'
);
create type public.email_status as enum ('pending', 'sent', 'skipped', 'failed');
create type public.reminder_kind as enum ('due_soon', 'reminder', 'escalation');
create type public.reminder_subject as enum ('initiative', 'task');
create type public.custom_field_entity as enum ('initiative', 'communication', 'contact', 'department');
create type public.custom_field_type as enum (
  'short_text', 'long_text', 'number', 'date', 'single_select', 'multi_select', 'member', 'checkbox', 'url'
);
create type public.audit_action as enum ('insert', 'update', 'delete');


-- -------------------------------------------------------------------------------------
-- 2. Pure helper functions
-- -------------------------------------------------------------------------------------

-- INI + 42 -> 'INI-0042'. Never truncates: 12345 -> 'INI-12345'.
create function private.format_ref(p_prefix text, p_number bigint)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select p_prefix || '-' || lpad(p_number::text, greatest(4, length(p_number::text)), '0')
$$;

-- array_to_string is only STABLE; generated tsvector columns need an IMMUTABLE wrapper.
create function private.text_array_to_string(p_values text[])
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select coalesce(array_to_string(p_values, ' '), '')
$$;


-- -------------------------------------------------------------------------------------
