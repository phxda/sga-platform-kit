-- Task 1.3: row rules for people, access and configuration (ARCHITECTURE.md 5.3), beyond
-- the matrix: members' own names, rosters scoped to a lead's committees, invitations'
-- revoked_by, and deletes that nobody may make.
begin;
\ir fixtures/rls.psql
select plan(36);

-- members ------------------------------------------------------------------------------

select ok(tests.can_as('viewer', $$update public.members set preferred_name = 'Vee' where id = tests.id('member:viewer')$$),
  'any member can change their own preferred name');
select ok(not tests.can_as('senator', $$update public.members set preferred_name = 'Hacked' where id = tests.id('member:other')$$),
  'a Senator cannot rename another member');
select ok(not tests.can_as('committee_lead', $$update public.members set full_name = 'Hacked' where id = tests.id('member:other')$$),
  'a Committee Lead cannot rename another member');
select ok(not tests.can_as('senator', $$update public.members set status = 'active' where id = tests.id('member:senator')$$),
  'nobody changes their own status directly (no grant)');
select ok(not tests.can_as('leadership', $$update public.members set status = 'deactivated', deactivated_at = now()
  where id = tests.id('member:other')$$), 'Leadership changes status only through set_member_status (1.4), not directly');
select ok(not tests.can_as('leadership', $$update public.members set user_id = null where id = tests.id('member:other')$$),
  'nobody can relink a member to another Auth account');
select ok(not tests.can_as('leadership', $$update public.members set profile_confirmed_at = now() where id = tests.id('member:other')$$),
  'profile_confirmed_at is set only by confirm_profile (1.4)');
select ok(not tests.can_as('leadership', $$delete from public.members where id = tests.id('member:other')$$),
  'members are never deleted, so authorship survives');
select ok(not tests.can_as('senator', $$insert into public.members (email) values ('sneaky@rls.test')$$),
  'a Senator cannot add members');

-- positions, committees, terms, member_positions ----------------------------------------

select ok(not tests.can_as('leadership', $$delete from public.positions where id = tests.id('position:advisor')$$),
  'positions are archived, not deleted');
select ok(tests.can_as('leadership', $$update public.positions set is_archived = true where id = tests.id('position:advisor')$$),
  'Leadership archives a position');
select ok(not tests.can_as('leadership', $$delete from public.committees where id = tests.id('committee:ss')$$),
  'committees are archived, not deleted');
select ok(not tests.can_as('committee_lead', $$update public.committees set description = 'Ours' where id = tests.id('committee:aa')$$),
  'a Committee Lead cannot edit their committee''s settings');
select ok(not tests.can_as('leadership', $$delete from public.member_positions where id = tests.id('assignment:other')$$),
  'assignments are ended, not deleted');
select ok(not tests.can_as('leadership', $$update public.member_positions set member_id = tests.id('member:leadership')
  where id = tests.id('assignment:other')$$), 'an assignment cannot be moved to another member');
select ok(not tests.can_as('leadership', $$update public.member_positions set assigned_by = tests.id('member:other')
  where id = tests.id('assignment:other')$$), 'assigned_by is not writable (it is the actor)');

-- committee_memberships ---------------------------------------------------------------------

insert into public.committee_memberships (committee_id, member_id) values
  (tests.id('committee:aa'), tests.id('member:other')),
  (tests.id('committee:ss'), tests.id('member:senator'));
select ok(tests.can_as('committee_lead', $$update public.committee_memberships set left_at = now()
  where committee_id = tests.id('committee:aa') and member_id = tests.id('member:other')$$),
  'a Committee Lead removes someone from their own committee''s roster');
select ok(not tests.can_as('committee_lead', $$update public.committee_memberships set left_at = now()
  where committee_id = tests.id('committee:ss')$$),
  'but not from another committee''s roster');
select ok(tests.can_as('lead_ss', $$update public.committee_memberships set left_at = now()
  where committee_id = tests.id('committee:ss')$$),
  'that committee''s own Vice Chair can');
select ok(not tests.can_as('committee_lead', $$update public.committee_memberships set committee_id = tests.id('committee:ss')
  where committee_id = tests.id('committee:aa')$$),
  'a roster row cannot be moved to another committee');
select ok(not tests.can_as('senator', $$insert into public.committee_memberships (committee_id, member_id)
  values (tests.id('committee:ss'), tests.id('member:nopos'))$$),
  'sitting on a roster does not let a Senator manage it');
select ok(tests.can_as('leadership', $$update public.committee_memberships set left_at = now()$$),
  'Leadership manages every roster');

-- invitations (D5) ----------------------------------------------------------------------------

select ok(tests.can_as('leadership', $$update public.invitations set revoked_at = now(), revoked_by = tests.id('member:leadership')
  where id = tests.id('invitation:invited')$$), 'Leadership revokes an invitation as themselves');
select ok(not tests.can_as('leadership', $$update public.invitations set revoked_at = now(), revoked_by = tests.id('member:other')
  where id = tests.id('invitation:invited')$$), 'Leadership cannot record another member as the revoker');
select ok(tests.can_as('leadership', $$update public.invitations set revoked_at = now()
  where id = tests.id('invitation:invited')$$), 'revoked_by may be left empty');
select ok(not tests.can_as('leadership', $$update public.invitations set accepted_at = now()
  where id = tests.id('invitation:invited')$$), 'nobody accepts an invitation by editing it (redeem does, 1.4)');
select ok(not tests.can_as('leadership', $$update public.invitations set invited_by = tests.id('member:other')
  where id = tests.id('invitation:invited')$$), 'invited_by is not writable');
select ok(not tests.can_as('leadership', $$delete from public.invitations where id = tests.id('invitation:invited')$$),
  'invitations are revoked, not deleted');
select ok(not tests.can_as('committee_lead', $$update public.invitations set revoked_at = now()
  where id = tests.id('invitation:invited')$$), 'a Committee Lead cannot revoke invitations');

-- settings and lists ----------------------------------------------------------------------------

select ok(not tests.can_as('leadership', $$insert into public.settings (id) values (true) on conflict do nothing$$),
  'the settings row is seeded, never inserted by a client');
select ok(not tests.can_as('leadership', $$delete from public.settings$$), 'and never deleted');
insert into public.escalation_recipient_positions (position_id) values (tests.id('position:president'));
select ok(not tests.can_as('senator', $$delete from public.escalation_recipient_positions$$),
  'a Senator cannot remove escalation recipients (D6)');
select ok(tests.can_as('leadership', $$delete from public.escalation_recipient_positions$$),
  'Leadership can');
select ok(tests.can_as('leadership', $$delete from public.outcomes where id = tests.id('outcome:success')$$),
  'Leadership deletes an unused list entry');
select ok(not tests.can_as('committee_lead', $$delete from public.outcomes where id = tests.id('outcome:success')$$),
  'a Committee Lead cannot');
select throws_ok(
  $$select tests.can_as('leadership', format('delete from public.initiative_statuses where id = %L', tests.id('status:proposed')))$$,
  '23503', null, 'a status in use cannot be deleted, even by Leadership (archive it instead)');

select * from finish();
rollback;
