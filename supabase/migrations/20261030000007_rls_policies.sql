-- =====================================================================================
-- Task 1.3: Row-Level Security policies (ARCHITECTURE.md sections 5.3 and 5.5).
--
-- RLS decides which rows; the column grants in migration 5 decide which operations and
-- columns. Conventions:
--   * One policy per operation per table, named <table>_<op>_<who>, for `authenticated`
--     only. `anon` has no grants and no policies.
--   * Statement-level checks wrap the helper in a scalar subquery,
--     (select private.has_capability('...')), so Postgres runs it once per statement.
--   * Update policies repeat the rule in `with check`, so a row can't be moved out of the
--     caller's reach.
--   * An operation with no policy is refused (deletes of records, D7).
--   * Rules that compare old and new values live in triggers (initiatives_abandon_guard).
--   * Where a creator may edit what they logged, they also need log_records still, so a
--     member moved to the Viewer tier becomes read-only, as the tier says.
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- People, committees and access (D1, D3, D5)
-- -------------------------------------------------------------------------------------

-- Members: everyone who can read records sees the member list; a member always sees their
-- own row. Names: the member themselves or Leadership (column grants limit it to names).
-- Status changes only through set_member_status (1.4).
create policy members_select_reader on public.members for select to authenticated
  using ((select private.has_capability('view_records')) or id = (select private.current_member_id()));
create policy members_insert_admin on public.members for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy members_update_self_or_admin on public.members for update to authenticated
  using (id = (select private.current_member_id()) or (select private.has_capability('administer')))
  with check (id = (select private.current_member_id()) or (select private.has_capability('administer')));

create policy positions_select_reader on public.positions for select to authenticated
  using ((select private.has_capability('view_records')));
create policy positions_insert_admin on public.positions for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy positions_update_admin on public.positions for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));

create policy committees_select_reader on public.committees for select to authenticated
  using ((select private.has_capability('view_records')));
create policy committees_insert_admin on public.committees for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy committees_update_admin on public.committees for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));

create policy terms_select_reader on public.terms for select to authenticated
  using ((select private.has_capability('view_records')));
create policy terms_insert_admin on public.terms for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy terms_update_admin on public.terms for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));

create policy member_positions_select_reader on public.member_positions for select to authenticated
  using ((select private.has_capability('view_records')));
create policy member_positions_insert_admin on public.member_positions for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy member_positions_update_admin on public.member_positions for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));

-- Roster: Leadership for any committee, a Committee Lead for the committees they lead.
create policy committee_memberships_select_reader on public.committee_memberships for select to authenticated
  using ((select private.has_capability('view_records')));
create policy committee_memberships_insert_roster_manager on public.committee_memberships for insert to authenticated
  with check (private.can_manage_roster(committee_id));
create policy committee_memberships_update_roster_manager on public.committee_memberships for update to authenticated
  using (private.can_manage_roster(committee_id))
  with check (private.can_manage_roster(committee_id));

-- Invitations carry token hashes: Leadership only. revoked_by is the one actor column a
-- client may write, and only as themselves (or cleared).
create policy invitations_select_admin on public.invitations for select to authenticated
  using ((select private.has_capability('administer')));
create policy invitations_insert_admin on public.invitations for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy invitations_update_admin on public.invitations for update to authenticated
  using ((select private.has_capability('administer')))
  with check (
    (select private.has_capability('administer'))
    and (revoked_by is null or revoked_by = (select private.current_member_id()))
  );


-- -------------------------------------------------------------------------------------
-- Configuration (D6, D8, D11): readable by members, written by Leadership
-- -------------------------------------------------------------------------------------

create policy settings_select_reader on public.settings for select to authenticated
  using ((select private.has_capability('view_records')));
create policy settings_update_admin on public.settings for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));

create policy escalation_recipient_positions_select_reader on public.escalation_recipient_positions
  for select to authenticated
  using ((select private.has_capability('view_records')));
create policy escalation_recipient_positions_insert_admin on public.escalation_recipient_positions
  for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy escalation_recipient_positions_delete_admin on public.escalation_recipient_positions
  for delete to authenticated
  using ((select private.has_capability('administer')));

-- Editable lists. Deleting an entry in use fails on its foreign keys; archive it instead.
create policy initiative_statuses_select_reader on public.initiative_statuses for select to authenticated
  using ((select private.has_capability('view_records')));
create policy initiative_statuses_insert_admin on public.initiative_statuses for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy initiative_statuses_update_admin on public.initiative_statuses for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));
create policy initiative_statuses_delete_admin on public.initiative_statuses for delete to authenticated
  using ((select private.has_capability('administer')));

create policy outcomes_select_reader on public.outcomes for select to authenticated
  using ((select private.has_capability('view_records')));
create policy outcomes_insert_admin on public.outcomes for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy outcomes_update_admin on public.outcomes for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));
create policy outcomes_delete_admin on public.outcomes for delete to authenticated
  using ((select private.has_capability('administer')));

create policy categories_select_reader on public.categories for select to authenticated
  using ((select private.has_capability('view_records')));
create policy categories_insert_admin on public.categories for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy categories_update_admin on public.categories for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));
create policy categories_delete_admin on public.categories for delete to authenticated
  using ((select private.has_capability('administer')));

create policy communication_channels_select_reader on public.communication_channels for select to authenticated
  using ((select private.has_capability('view_records')));
create policy communication_channels_insert_admin on public.communication_channels for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy communication_channels_update_admin on public.communication_channels for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));
create policy communication_channels_delete_admin on public.communication_channels for delete to authenticated
  using ((select private.has_capability('administer')));

create policy communication_statuses_select_reader on public.communication_statuses for select to authenticated
  using ((select private.has_capability('view_records')));
create policy communication_statuses_insert_admin on public.communication_statuses for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy communication_statuses_update_admin on public.communication_statuses for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));
create policy communication_statuses_delete_admin on public.communication_statuses for delete to authenticated
  using ((select private.has_capability('administer')));

create policy custom_field_defs_select_reader on public.custom_field_defs for select to authenticated
  using ((select private.has_capability('view_records')));
create policy custom_field_defs_insert_admin on public.custom_field_defs for insert to authenticated
  with check ((select private.has_capability('administer')));
create policy custom_field_defs_update_admin on public.custom_field_defs for update to authenticated
  using ((select private.has_capability('administer')))
  with check ((select private.has_capability('administer')));
create policy custom_field_defs_delete_admin on public.custom_field_defs for delete to authenticated
  using ((select private.has_capability('administer')));


-- -------------------------------------------------------------------------------------
-- Initiatives (D2, D7)
-- -------------------------------------------------------------------------------------

-- Create: Senators and up (D2), as the originator; Leadership may name anyone. Edit:
-- can_edit_initiative. Abandon and originator changes: initiatives_abandon_guard. Delete:
-- nobody (D7; no grant and no policy).
create policy initiatives_select_reader on public.initiatives for select to authenticated
  using ((select private.has_capability('view_records')));
create policy initiatives_insert_creator on public.initiatives for insert to authenticated
  with check (
    (select private.has_capability('create_initiative'))
    and (originating_member_id = (select private.current_member_id())
         or (select private.has_capability('edit_any_initiative')))
  );
create policy initiatives_update_editor on public.initiatives for update to authenticated
  using (private.can_edit_initiative(id))
  with check (private.can_edit_initiative(id));

-- Owners: editors add, change and remove them. The check runs before the new row exists,
-- so nobody can grant themselves edit rights by adding their own committee.
create policy initiative_owners_select_reader on public.initiative_owners for select to authenticated
  using ((select private.has_capability('view_records')));
create policy initiative_owners_insert_editor on public.initiative_owners for insert to authenticated
  with check (private.can_edit_initiative(initiative_id));
create policy initiative_owners_update_editor on public.initiative_owners for update to authenticated
  using (private.can_edit_initiative(initiative_id))
  with check (private.can_edit_initiative(initiative_id));
create policy initiative_owners_delete_editor on public.initiative_owners for delete to authenticated
  using (private.can_edit_initiative(initiative_id));

create policy progress_updates_select_reader on public.progress_updates for select to authenticated
  using ((select private.has_capability('view_records')));
create policy progress_updates_insert_editor on public.progress_updates for insert to authenticated
  with check (private.can_edit_initiative(initiative_id));
create policy progress_updates_update_author on public.progress_updates for update to authenticated
  using (author_id = (select private.current_member_id()))
  with check (author_id = (select private.current_member_id()));

create policy blockers_select_reader on public.blockers for select to authenticated
  using ((select private.has_capability('view_records')));
create policy blockers_insert_editor on public.blockers for insert to authenticated
  with check (private.can_edit_initiative(initiative_id));
create policy blockers_update_editor on public.blockers for update to authenticated
  using (private.can_edit_initiative(initiative_id))
  with check (private.can_edit_initiative(initiative_id));

-- Update requests (5.3) are resolved by trigger; no client updates or deletes.
create policy update_requests_select_reader on public.update_requests for select to authenticated
  using ((select private.has_capability('view_records')));
create policy update_requests_insert_requester on public.update_requests for insert to authenticated
  with check (private.can_request_update(initiative_id));


-- -------------------------------------------------------------------------------------
-- Directory: a shared directory any logger maintains; nothing is deleted (archive)
-- -------------------------------------------------------------------------------------

create policy departments_select_reader on public.departments for select to authenticated
  using ((select private.has_capability('view_records')));
create policy departments_insert_logger on public.departments for insert to authenticated
  with check ((select private.has_capability('log_records')));
create policy departments_update_logger on public.departments for update to authenticated
  using ((select private.has_capability('log_records')))
  with check ((select private.has_capability('log_records')));

create policy contacts_select_reader on public.contacts for select to authenticated
  using ((select private.has_capability('view_records')));
create policy contacts_insert_logger on public.contacts for insert to authenticated
  with check ((select private.has_capability('log_records')));
create policy contacts_update_logger on public.contacts for update to authenticated
  using ((select private.has_capability('log_records')))
  with check ((select private.has_capability('log_records')));

create policy relationship_owners_select_reader on public.relationship_owners for select to authenticated
  using ((select private.has_capability('view_records')));
create policy relationship_owners_insert_assigner on public.relationship_owners for insert to authenticated
  with check ((select private.has_capability('assign_relationship_owners')));
create policy relationship_owners_update_assigner on public.relationship_owners for update to authenticated
  using ((select private.has_capability('assign_relationship_owners')))
  with check ((select private.has_capability('assign_relationship_owners')));


-- -------------------------------------------------------------------------------------
-- Communications
-- -------------------------------------------------------------------------------------

create policy communications_select_reader on public.communications for select to authenticated
  using ((select private.has_capability('view_records')));
create policy communications_insert_logger on public.communications for insert to authenticated
  with check ((select private.has_capability('log_records')));
create policy communications_update_editor on public.communications for update to authenticated
  using (private.can_edit_communication(id))
  with check (private.can_edit_communication(id));

-- Children follow their communication. Adding yourself as a participant needs edit rights
-- first, so it can't be used to gain them.
create policy communication_participants_select_reader on public.communication_participants
  for select to authenticated
  using ((select private.has_capability('view_records')));
create policy communication_participants_insert_editor on public.communication_participants
  for insert to authenticated
  with check (private.can_edit_communication(communication_id));
create policy communication_participants_delete_editor on public.communication_participants
  for delete to authenticated
  using (private.can_edit_communication(communication_id));

create policy communication_responses_select_reader on public.communication_responses
  for select to authenticated
  using ((select private.has_capability('view_records')));
create policy communication_responses_insert_editor on public.communication_responses
  for insert to authenticated
  with check (private.can_edit_communication(communication_id));
create policy communication_responses_update_editor on public.communication_responses
  for update to authenticated
  using (private.can_edit_communication(communication_id))
  with check (private.can_edit_communication(communication_id));

create policy communication_commitments_select_reader on public.communication_commitments
  for select to authenticated
  using ((select private.has_capability('view_records')));
create policy communication_commitments_insert_editor on public.communication_commitments
  for insert to authenticated
  with check (private.can_edit_communication(communication_id));
create policy communication_commitments_update_editor on public.communication_commitments
  for update to authenticated
  using (private.can_edit_communication(communication_id))
  with check (private.can_edit_communication(communication_id));


-- -------------------------------------------------------------------------------------
-- Tasks: Calendar and Follow-Ups are own items except for Leadership (5.2 note 2)
-- -------------------------------------------------------------------------------------

-- A task linked to an initiative or communication is part of that record and visible to
-- everyone who can read records. A standalone task is visible to its owner, its creator
-- and Leadership (view_all_calendars).
create policy tasks_select_visible on public.tasks for select to authenticated
  using (
    owner_id = (select private.current_member_id())
    or created_by = (select private.current_member_id())
    or (select private.has_capability('view_all_calendars'))
    or ((initiative_id is not null or communication_id is not null)
        and (select private.has_capability('view_records')))
  );
create policy tasks_insert_logger on public.tasks for insert to authenticated
  with check ((select private.has_capability('log_records')));
-- Owner (any tier, so anyone assigned a follow-up can close it), creator, Leadership, or
-- whoever can edit the linked initiative or communication. Nothing is deleted (cancel).
create policy tasks_update_editor on public.tasks for update to authenticated
  using (
    owner_id = (select private.current_member_id())
    or created_by = (select private.current_member_id())
    or (select private.has_capability('edit_any_record'))
    or (initiative_id is not null and private.can_edit_initiative(initiative_id))
    or (communication_id is not null and private.can_edit_communication(communication_id))
  )
  with check (
    owner_id = (select private.current_member_id())
    or created_by = (select private.current_member_id())
    or (select private.has_capability('edit_any_record'))
    or (initiative_id is not null and private.can_edit_initiative(initiative_id))
    or (communication_id is not null and private.can_edit_communication(communication_id))
  );


-- -------------------------------------------------------------------------------------
-- Decisions, documents and record links
-- -------------------------------------------------------------------------------------

create policy decisions_select_reader on public.decisions for select to authenticated
  using ((select private.has_capability('view_records')));
create policy decisions_insert_logger on public.decisions for insert to authenticated
  with check ((select private.has_capability('log_records')));
create policy decisions_update_editor on public.decisions for update to authenticated
  using (
    (created_by = (select private.current_member_id()) and (select private.has_capability('log_records')))
    or (select private.has_capability('edit_any_record'))
  )
  with check (
    (created_by = (select private.current_member_id()) and (select private.has_capability('log_records')))
    or (select private.has_capability('edit_any_record'))
  );

-- Same rule as private.can_read_document, written with statement-level subqueries so a list
-- of documents doesn't recompute capabilities per row.
create policy documents_select_reader on public.documents for select to authenticated
  using (
    uploaded_by = (select private.current_member_id())
    or (select private.has_capability('edit_any_record'))
    or ((select private.has_capability('view_records')) and private.document_is_attached(id))
  );
create policy documents_insert_logger on public.documents for insert to authenticated
  with check ((select private.has_capability('log_records')));
create policy documents_update_editor on public.documents for update to authenticated
  using (
    (uploaded_by = (select private.current_member_id()) and (select private.has_capability('log_records')))
    or (select private.has_capability('edit_any_record'))
  )
  with check (
    (uploaded_by = (select private.current_member_id()) and (select private.has_capability('log_records')))
    or (select private.has_capability('edit_any_record'))
  );

-- Links: any logger links records, but a document end must be one the caller can read, so
-- nobody can publish someone else's unattached upload by linking it.
create policy record_links_select_reader on public.record_links for select to authenticated
  using ((select private.has_capability('view_records')));
create policy record_links_insert_logger on public.record_links for insert to authenticated
  with check (
    (select private.has_capability('log_records'))
    and (a_type <> 'document' or private.can_read_document(a_id))
    and (b_type <> 'document' or private.can_read_document(b_id))
  );
create policy record_links_delete_editor on public.record_links for delete to authenticated
  using (
    (created_by = (select private.current_member_id()) and (select private.has_capability('log_records')))
    or (select private.has_capability('edit_any_record'))
    or (a_type = 'initiative' and private.can_edit_initiative(a_id))
    or (b_type = 'initiative' and private.can_edit_initiative(b_id))
  );


-- -------------------------------------------------------------------------------------
-- Personal workspace, notifications, jobs, reports, autofill, audit
-- -------------------------------------------------------------------------------------

-- Personal entries: owner only, for every tier including Leadership. Shared entries: the
-- owner, and Leadership reads them (5.2 note 3). Search never indexes notebook entries and
-- exports never include them (sections 10 and 13).
create policy notebook_entries_select_owner_or_reader on public.notebook_entries for select to authenticated
  using (
    owner_id = (select private.current_member_id())
    or (visibility = 'shared' and (select private.has_capability('read_shared_notebooks')))
  );
create policy notebook_entries_insert_owner on public.notebook_entries for insert to authenticated
  with check (owner_id = (select private.current_member_id()));
create policy notebook_entries_update_owner on public.notebook_entries for update to authenticated
  using (owner_id = (select private.current_member_id()))
  with check (owner_id = (select private.current_member_id()));
create policy notebook_entries_delete_owner on public.notebook_entries for delete to authenticated
  using (owner_id = (select private.current_member_id()));

-- Notifications are created only inside the database (5.1). Recipients mark them read.
create policy notifications_select_recipient on public.notifications for select to authenticated
  using (recipient_id = (select private.current_member_id()));
create policy notifications_update_recipient on public.notifications for update to authenticated
  using (recipient_id = (select private.current_member_id()))
  with check (recipient_id = (select private.current_member_id()));

create policy notification_preferences_select_owner on public.notification_preferences for select to authenticated
  using (member_id = (select private.current_member_id()));
create policy notification_preferences_insert_owner on public.notification_preferences for insert to authenticated
  with check (member_id = (select private.current_member_id()));
create policy notification_preferences_update_owner on public.notification_preferences for update to authenticated
  using (member_id = (select private.current_member_id()))
  with check (member_id = (select private.current_member_id()));
create policy notification_preferences_delete_owner on public.notification_preferences for delete to authenticated
  using (member_id = (select private.current_member_id()));

-- Written only by reset_calendar_token (5.4).
create policy calendar_feeds_select_owner on public.calendar_feeds for select to authenticated
  using (member_id = (select private.current_member_id()));

-- Written only by the job (5.2).
create policy reminder_log_select_recipient_or_reader on public.reminder_log for select to authenticated
  using (
    recipient_id = (select private.current_member_id())
    or (select private.has_capability('view_all_calendars'))
  );

-- Reports and Analytics is Leadership-only (D4).
create policy saved_reports_select_reporter on public.saved_reports for select to authenticated
  using ((select private.has_capability('reports_tab')));
create policy saved_reports_insert_reporter on public.saved_reports for insert to authenticated
  with check (
    (select private.has_capability('reports_tab'))
    and owner_id = (select private.current_member_id())
  );
create policy saved_reports_update_owner on public.saved_reports for update to authenticated
  using (
    owner_id = (select private.current_member_id())
    and (select private.has_capability('reports_tab'))
  )
  with check (
    owner_id = (select private.current_member_id())
    and (select private.has_capability('reports_tab'))
  );
create policy saved_reports_delete_owner on public.saved_reports for delete to authenticated
  using (
    owner_id = (select private.current_member_id())
    and (select private.has_capability('reports_tab'))
  );

-- D11 usage rows: a member's own, or Leadership. Monthly totals for everyone come from a
-- security definer count (14).
create policy autofill_calls_select_own_or_admin on public.autofill_calls for select to authenticated
  using (
    member_id = (select private.current_member_id())
    or (select private.has_capability('administer'))
  );
create policy autofill_calls_insert_logger on public.autofill_calls for insert to authenticated
  with check (
    (select private.has_capability('log_records'))
    and member_id = (select private.current_member_id())
  );

-- Initiative changelogs and communication history are part of those records; access
-- changes (members, positions) are Leadership-only. Written only by private.audit_changes.
create policy audit_log_select_reader on public.audit_log for select to authenticated
  using (
    (entity_type in ('initiative', 'communication') and (select private.has_capability('view_records')))
    or (entity_type in ('member', 'position') and (select private.has_capability('administer')))
  );
