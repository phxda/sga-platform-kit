-- Task 1.4: invitations and accounts (ARCHITECTURE.md section 4): invite, resend, revoke,
-- deactivate, confirm_profile, sign_in_check, and the service-role redeem functions.
begin;
\ir fixtures/rls.psql
select plan(70);

create function tests.hash(p_seed text) returns text language sql immutable as
$$ select encode(sha256(convert_to(p_seed, 'utf8')), 'hex') $$;
grant execute on function tests.hash(text) to authenticated, anon, service_role;
grant usage on schema tests to service_role;
grant select on tests.ids to service_role;
grant execute on function tests.id(text) to service_role;

-- invite_member --------------------------------------------------------------------------

select tests.act_as('leadership');
select lives_ok(
  format($$select * from public.invite_member('  New.Person@Example.EDU ', 'New Person',
    jsonb_build_array(jsonb_build_object('positionId', %L)), %L)$$, tests.id('position:caucus'), tests.hash('t1')),
  'Leadership invites a new person with a position');
select tests.act_as_owner();

select is((select status::text from public.members where email = 'new.person@example.edu'), 'invited',
  'the member is stored lowercased and trimmed, status invited');
select is((select count(*) from public.member_positions mp join public.members m on m.id = mp.member_id
  where m.email = 'new.person@example.edu'), 1::bigint, 'the position was assigned');
select is((select (i.expires_at - i.created_at) >= interval '13 days 23 hours' and (i.expires_at - i.created_at) <= interval '14 days 1 hour'
  from public.invitations i where i.email = 'new.person@example.edu'), true, 'the invitation expires in 14 days (D5)');
select is((select i.token_hash from public.invitations i where i.email = 'new.person@example.edu'), tests.hash('t1'),
  'only the token hash is stored');
select is((select m.created_by from public.members m where m.email = 'new.person@example.edu'), tests.id('member:leadership'),
  'invited_by and created_by default to the inviter');

-- Positions on an invited member grant nothing until accepted.
select is(
  (select count(*) from public.member_positions mp join public.members m on m.id = mp.member_id
   where m.email = 'new.person@example.edu' and m.status = 'active'), 0::bigint,
  'an invited member is not active, so their positions grant nothing');

-- Re-inviting after expiry replaces the positions picked the first time.
update public.invitations set expires_at = now() - interval '1 day' where email = 'new.person@example.edu';
select tests.act_as('leadership');
select lives_ok(
  format($$select * from public.invite_member('new.person@example.edu', null,
    jsonb_build_array(jsonb_build_object('positionId', %L)), %L)$$, tests.id('position:treasurer'), tests.hash('t1b')),
  'a wrong position is fixed by re-inviting');
select tests.act_as_owner();
select is((select count(*) from public.member_positions mp join public.members m on m.id = mp.member_id
  where m.email = 'new.person@example.edu' and mp.ended_at is null), 1::bigint,
  're-invite leaves exactly one current position');
select is((select mp.position_id from public.member_positions mp join public.members m on m.id = mp.member_id
  where m.email = 'new.person@example.edu' and mp.ended_at is null), tests.id('position:treasurer'),
  'and it is the newly chosen one, not the first');
select is((select count(*) from public.member_positions mp join public.members m on m.id = mp.member_id
  where m.email = 'new.person@example.edu' and mp.position_id = tests.id('position:caucus') and mp.ended_at is not null),
  1::bigint, 'the first choice was ended, not deleted');

-- Class senator and chair carry their scope.
select tests.act_as('leadership');
select lives_ok(
  format($$select * from public.invite_member('chair@example.edu', null,
    jsonb_build_array(jsonb_build_object('positionId', %L, 'committeeId', %L),
                      jsonb_build_object('positionId', %L, 'classYear', 2027)), %L)$$,
    tests.id('position:chair'), tests.id('committee:ss'), tests.id('position:class'), tests.hash('t2')),
  'a chair (committee) and a class senator (class year) can be invited together');
select tests.act_as_owner();
select is((select count(*) from public.member_positions mp join public.members m on m.id = mp.member_id
  where m.email = 'chair@example.edu' and (mp.committee_id = tests.id('committee:ss') or mp.class_year = 2027)),
  2::bigint, 'committee and class year were stored on the assignments');

select tests.act_as('leadership');
select throws_ok(
  format($$select * from public.invite_member('nocommittee@example.edu', null,
    jsonb_build_array(jsonb_build_object('positionId', %L)), %L)$$, tests.id('position:chair'), tests.hash('t3')),
  'SG005', null, 'a chair without a committee is refused');
select throws_ok(
  format($$select * from public.invite_member('nopos@example.edu', null, '[]'::jsonb, %L)$$, tests.hash('t4')),
  '22023', 'Choose at least one position.', 'at least one position is required');
select throws_ok(
  format($$select * from public.invite_member('not an email', null,
    jsonb_build_array(jsonb_build_object('positionId', %L)), %L)$$, tests.id('position:caucus'), tests.hash('t5')),
  '22023', 'Enter a valid email address.', 'a malformed email is refused');
select throws_ok(
  format($$select * from public.invite_member('senator@rls.test', null,
    jsonb_build_array(jsonb_build_object('positionId', %L)), %L)$$, tests.id('position:caucus'), tests.hash('t6')),
  '23505', 'senator@rls.test is already a member.', 'inviting an active member is refused');
select throws_ok(
  format($$select * from public.invite_member('deactivated@rls.test', null,
    jsonb_build_array(jsonb_build_object('positionId', %L)), %L)$$, tests.id('position:caucus'), tests.hash('t7')),
  '23505', 'deactivated@rls.test is already a member.', 'a deactivated member is reactivated, not re-invited');
select throws_ok(
  format($$select * from public.invite_member('invited@rls.test', null,
    jsonb_build_array(jsonb_build_object('positionId', %L)), %L)$$, tests.id('position:caucus'), tests.hash('t8')),
  '23505', 'invited@rls.test already has an open invitation. Resend it instead.',
  'a second open invitation for the same person is refused');
select tests.act_as_owner();

-- Who may invite
select tests.act_as('committee_lead');
select throws_ok(
  format($$select * from public.invite_member('x@example.edu', null,
    jsonb_build_array(jsonb_build_object('positionId', %L)), %L)$$, tests.id('position:caucus'), tests.hash('t9')),
  '42501', null, 'a Committee Lead cannot invite');
select tests.act_as('senator');
select throws_ok(
  format($$select * from public.invite_member('x@example.edu', null,
    jsonb_build_array(jsonb_build_object('positionId', %L)), %L)$$, tests.id('position:caucus'), tests.hash('t9')),
  '42501', null, 'a Senator cannot invite');
select tests.act_as('anon');
select throws_ok(
  format($$select * from public.invite_member('x@example.edu', null, '[]'::jsonb, %L)$$, tests.hash('t9')),
  '42501', null, 'anon cannot call invite_member at all');
select tests.act_as_owner();

-- resend / revoke ----------------------------------------------------------------------------

select tests.act_as('leadership');
select lives_ok(
  format($$select * from public.resend_invitation(%L, %L)$$, tests.id('invitation:invited'), tests.hash('r1')),
  'Leadership resends an open invitation');
select tests.act_as_owner();
select is((select token_hash from public.invitations where id = tests.id('invitation:invited')), tests.hash('r1'),
  'resend replaces the token');
select is((select send_count from public.invitations where id = tests.id('invitation:invited')), 2,
  'resend bumps send_count');

-- An expired invitation can be resent, which restarts the 14 days.
update public.invitations set expires_at = now() - interval '1 day' where id = tests.id('invitation:invited');
select tests.act_as('leadership');
select lives_ok(
  format($$select * from public.resend_invitation(%L, %L)$$, tests.id('invitation:invited'), tests.hash('r2')),
  'an expired invitation can be resent');
select tests.act_as_owner();
select ok((select expires_at > now() + interval '13 days' from public.invitations where id = tests.id('invitation:invited')),
  'and the expiry restarts');

select tests.act_as('senator');
select throws_ok(format($$select * from public.resend_invitation(%L, %L)$$, tests.id('invitation:invited'), tests.hash('r3')),
  '42501', null, 'a Senator cannot resend');
select throws_ok(format($$select public.revoke_invitation(%L)$$, tests.id('invitation:invited')),
  '42501', null, 'a Senator cannot revoke');
select tests.act_as_owner();

select tests.act_as('leadership');
select lives_ok(format($$select public.revoke_invitation(%L)$$, tests.id('invitation:invited')), 'Leadership revokes');
select throws_ok(format($$select * from public.resend_invitation(%L, %L)$$, tests.id('invitation:invited'), tests.hash('r4')),
  'P0002', 'That invitation can no longer be resent.', 'a revoked invitation cannot be resent');
select tests.act_as_owner();
select is((select revoked_by from public.invitations where id = tests.id('invitation:invited')), tests.id('member:leadership'),
  'revoked_by records who revoked');

-- sign_in_check -------------------------------------------------------------------------------

select tests.act_as('anon');
select is(public.sign_in_check('senator@rls.test'), 'ok', 'an active member may sign in');
select is(public.sign_in_check('  SENATOR@rls.test '), 'ok', 'case and spaces do not matter');
select is(public.sign_in_check('stranger@example.edu'), 'not_invited', 'an unknown email is not invited');
select is(public.sign_in_check('deactivated@rls.test'), 'deactivated', 'a deactivated member is refused');
select is(public.sign_in_check('new.person@example.edu'), 'invitation_pending', 'an unaccepted invitation is pending');
select is(public.sign_in_check('invited@rls.test'), 'not_invited', 'a revoked invitation counts as no invitation');
select is(public.public_branding(), null, 'no logo set: the placeholder shows');
select is(tests.can('select 1 from public.members'), false, 'anon still reads no tables');
select tests.act_as_owner();

-- set_member_status ----------------------------------------------------------------------------

select tests.act_as('leadership');
select lives_ok(format($$select public.set_member_status(%L, 'deactivated')$$, tests.id('member:senator')),
  'Leadership deactivates a member');
select tests.act_as_owner();
select tests.act_as('senator');
select is(private.current_member_id(), null, 'a deactivated member has no member id, so every policy refuses them');
select is((select count(*) from public.initiatives), 0::bigint, 'and reads nothing');
select tests.act_as_owner();
select is((select count(*) from public.initiatives where originating_member_id = tests.id('member:senator')), 1::bigint,
  'their records and authorship are kept');

select tests.act_as('leadership');
select throws_ok(format($$select public.set_member_status(%L, 'deactivated')$$, tests.id('member:leadership')),
  '22023', 'You can''t change your own status.', 'nobody deactivates themselves');
select throws_ok(format($$select public.set_member_status(%L, 'active')$$, tests.id('member:viewer')),
  '22023', 'Only a deactivated member can be reactivated.', 'an active member is not "reactivated"');
select lives_ok(format($$select public.set_member_status(%L, 'active')$$, tests.id('member:senator')),
  'Leadership reactivates a deactivated member');
select tests.act_as_owner();
select tests.act_as('senator');
select isnt(private.current_member_id(), null, 'the reactivated member has access again');
select tests.act_as_owner();
select tests.act_as('executive');
select throws_ok(format($$select public.set_member_status(%L, 'deactivated')$$, tests.id('member:viewer')),
  '42501', null, 'only Leadership can deactivate');
select tests.act_as_owner();

-- Deactivating a still-invited member also revokes their open invitation.
select tests.act_as('leadership');
select lives_ok(format($$select public.set_member_status(%L, 'deactivated')$$,
  (select id from public.members where email = 'new.person@example.edu')), 'an invited member can be deactivated');
select tests.act_as_owner();
select ok((select bool_and(revoked_at is not null) from public.invitations where email = 'new.person@example.edu'),
  'which revokes the open invitation');

-- confirm_profile ------------------------------------------------------------------------------

select tests.act_as('viewer');
select lives_ok($$select public.confirm_profile('  Vera Viewer ', ' Vee ')$$, 'a member confirms their own names');
select tests.act_as_owner();
select is((select full_name || '/' || preferred_name || '/' || display_name from public.members where id = tests.id('member:viewer')),
  'Vera Viewer/Vee/Vee', 'names are trimmed and the preferred name is displayed');
select ok((select profile_confirmed_at is not null from public.members where id = tests.id('member:viewer')),
  'profile_confirmed_at is set');
select tests.act_as('viewer');
select throws_ok($$select public.confirm_profile('', null)$$, '22023', 'Enter your full name (up to 120 characters).',
  'a name is required');
select tests.act_as('invited');
select throws_ok($$select public.confirm_profile('Ina Invited', null)$$, '42501', null,
  'someone who has not accepted an invitation cannot confirm a profile');
select tests.act_as('anon');
select throws_ok($$select public.confirm_profile('Anon', null)$$, '42501', null, 'anon cannot call confirm_profile');
select tests.act_as_owner();

-- lookup_invitation / accept_invitation (service role only) --------------------------------------

select is(tests.can_as('leadership', $$select * from public.lookup_invitation('x')$$), false,
  'signed-in members cannot call lookup_invitation');
select is(tests.can_as('anon', $$select public.accept_invitation('x', gen_random_uuid())$$), false,
  'anon cannot call accept_invitation');

insert into auth.users (id, instance_id, aud, role, email)
values (tests.put('user:newbie', gen_random_uuid()), '00000000-0000-0000-0000-000000000000', 'authenticated',
        'authenticated', 'chair@example.edu');
set local role service_role;
select is((select state from public.lookup_invitation(tests.hash('t2'))), 'ok', 'a fresh link is ok');
select is((select auth_user_id from public.lookup_invitation(tests.hash('t2'))), tests.id('user:newbie'),
  'the lookup finds an existing Auth user by email');
select is((select state from public.lookup_invitation(tests.hash('nope'))), null, 'an unknown token finds nothing');
select is((select state from public.lookup_invitation(tests.hash('r2'))), 'invalid', 'a revoked link is invalid');
reset role;
update public.invitations set expires_at = now() - interval '1 minute' where token_hash = tests.hash('t2');
set local role service_role;
select is((select state from public.lookup_invitation(tests.hash('t2'))), 'expired', 'an old link has expired');
select is(public.accept_invitation(tests.hash('t2'), tests.id('user:newbie')), false, 'an expired link cannot be accepted');
reset role;
update public.invitations set expires_at = now() + interval '1 day' where token_hash = tests.hash('t2');
set local role service_role;
select is(public.accept_invitation(tests.hash('t2'), tests.id('user:newbie')), true, 'a valid link is accepted');
select is(public.accept_invitation(tests.hash('t2'), tests.id('user:newbie')), false, 'and only once');
select is((select state from public.lookup_invitation(tests.hash('t2'))), 'used', 'a used link says so');
reset role;
select is((select status::text from public.members where email = 'chair@example.edu'), 'active', 'accepting activates the member');
select is((select user_id from public.members where email = 'chair@example.edu'), tests.id('user:newbie'),
  'and links the Auth account');

select * from finish();
rollback;
