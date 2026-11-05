-- Task 1.3: the permission helpers (ARCHITECTURE.md 5.1 and 5.4): tiers come from current
-- positions, capabilities are their union (D1), committee scope, my_access(), and access
-- following a position's tier immediately, in the same session, with no deploy.
begin;
\ir fixtures/rls.psql
select plan(53);

-- tier_capabilities -------------------------------------------------------------------

select ok(
  private.tier_capabilities('viewer') <@ private.tier_capabilities('executive')
  and private.tier_capabilities('executive') <@ private.tier_capabilities('senator')
  and private.tier_capabilities('senator') <@ private.tier_capabilities('committee_lead')
  and private.tier_capabilities('committee_lead') <@ private.tier_capabilities('leadership'),
  'each tier has every capability of the tiers below it');
select is(cardinality(private.all_capabilities()), 21, 'twenty-one capabilities exist (finance_access, task 11.1)');
select is(private.tier_capabilities('viewer'), array['view_records'], 'Viewer only reads');
select ok(not ('create_initiative' = any (private.tier_capabilities('executive'))),
  'Executive tier cannot create initiatives (D1, D2)');
select ok('create_initiative' = any (private.tier_capabilities('senator')), 'Senators create initiatives (D2)');
select ok(not ('reports_tab' = any (private.tier_capabilities('committee_lead'))),
  'the Reports tab is Leadership-only (D4)');
select ok(not ('administer' = any (private.tier_capabilities('committee_lead'))),
  'administration is Leadership-only (D3)');
select throws_ok($$select private.has_capability('delete_everything')$$, '22023', null,
  'an unknown capability raises instead of returning false');

-- Tiers and capabilities per member --------------------------------------------------

select is(tests.count_as('viewer', $$select count(*) from unnest(private.current_tiers()) t where t = 'viewer'$$), 1::bigint,
  'an SGA Advisor holds the viewer tier');
select is((select private.current_capabilities() from (select tests.act_as('viewer')) x),
  private.tier_capabilities('viewer'), 'viewer capabilities');
select tests.act_as_owner();
select is((select private.current_capabilities() from (select tests.act_as('executive')) x),
  private.tier_capabilities('executive'), 'executive capabilities (Treasurer)');
select tests.act_as_owner();
select is((select private.current_capabilities() from (select tests.act_as('senator')) x),
  private.tier_capabilities('senator'), 'senator capabilities (Caucus Senator)');
select tests.act_as_owner();
select is((select private.current_capabilities() from (select tests.act_as('committee_lead')) x),
  private.tier_capabilities('committee_lead'), 'committee lead capabilities (Committee Chair)');
select tests.act_as_owner();
select is((select private.current_capabilities() from (select tests.act_as('lead_ss')) x),
  private.tier_capabilities('committee_lead'), 'Vice Chairs get the same powers as Chairs (D1 default)');
select tests.act_as_owner();
select is((select private.current_capabilities() from (select tests.act_as('leadership')) x),
  private.all_capabilities(), 'Leadership has every capability (D3)');
select tests.act_as_owner();

-- Union over positions (D1): SGA Advisor (viewer) + Class of 2028 Senator (senator).
select is((select private.current_tiers() from (select tests.act_as('multi')) x),
  array['viewer', 'senator']::public.tier[], 'a member with two positions holds both tiers');
select tests.act_as_owner();
select is((select private.current_capabilities() from (select tests.act_as('multi')) x),
  private.tier_capabilities('senator'), 'their capabilities are the union of both tiers');
select tests.act_as_owner();
select ok(tests.can_as('multi', $$insert into public.initiatives (title, description, category_id, status_id, target_date)
  values ('Union', 'd', tests.id('category:other'), tests.id('status:proposed'), current_date + 30)$$),
  'the Senator position lets the Advisor-and-Senator create an initiative');

-- Union of committee scope: chair of Academic Affairs who is also vice chair of Student Services.
select tests.assign('committee_lead', 'vice_chair', 'ss');
select is((select cardinality(private.lead_committee_ids()) from (select tests.act_as('committee_lead')) x), 2,
  'committee scope is the union of the committees a member leads');
select tests.act_as_owner();
select ok(tests.can_as('committee_lead', $$update public.initiatives set notes = 'x' where id = tests.id('ini_ss')$$),
  'with the second position, they edit the second committee''s initiatives');
update public.member_positions set ended_at = now()
 where member_id = tests.id('member:committee_lead') and position_id = tests.id('position:vice_chair');

-- Committee scope ----------------------------------------------------------------------

select is((select private.lead_committee_ids() from (select tests.act_as('committee_lead')) x),
  array[tests.id('committee:aa')], 'a Committee Chair leads their committee');
select tests.act_as_owner();
select ok((select private.is_committee_lead(tests.id('committee:aa')) from (select tests.act_as('committee_lead')) x),
  'is_committee_lead is true for their committee');
select tests.act_as_owner();
select ok(not (select private.is_committee_lead(tests.id('committee:ss')) from (select tests.act_as('committee_lead')) x),
  'and false for another');
select tests.act_as_owner();
select is((select private.lead_committee_ids() from (select tests.act_as('leadership')) x), '{}'::uuid[],
  'Leadership leads no committee by position (it has the any-committee capabilities instead)');
select tests.act_as_owner();
select is((select private.my_committee_ids() from (select tests.act_as('executive')) x),
  array[tests.id('committee:exec')], 'a Treasurer is affiliated with Executive through the position');
select tests.act_as_owner();
insert into public.committee_memberships (committee_id, member_id)
values (tests.id('committee:ss'), tests.id('member:senator'));
select is((select private.my_committee_ids() from (select tests.act_as('senator')) x),
  array[tests.id('committee:ss')], 'a roster membership is an affiliation');
select tests.act_as_owner();
select is((select private.lead_committee_ids() from (select tests.act_as('senator')) x), '{}'::uuid[],
  'but sitting on a roster does not make a member a Committee Lead');
select tests.act_as_owner();
update public.committee_memberships set left_at = now() where member_id = tests.id('member:senator');

-- my_access() ---------------------------------------------------------------------------

select is((select public.my_access() from (select tests.act_as('committee_lead')) x),
  jsonb_build_object(
    'member_id', tests.id('member:committee_lead'),
    'tiers', jsonb_build_array('committee_lead'),
    'capabilities', to_jsonb(private.tier_capabilities('committee_lead')),
    'lead_committee_ids', jsonb_build_array(tests.id('committee:aa')),
    'committee_ids', jsonb_build_array(tests.id('committee:aa'))),
  'my_access() describes the signed-in member');
select tests.act_as_owner();
select is((select public.my_access() from (select tests.act_as('invited')) x),
  '{"member_id": null, "tiers": [], "capabilities": [], "lead_committee_ids": [], "committee_ids": []}'::jsonb,
  'my_access() is empty for an invited member, whatever positions they were given');
select tests.act_as_owner();
select is((select public.my_access() ->> 'member_id' from (select tests.act_as('deactivated')) x), null,
  'my_access() is empty for a deactivated member');
select tests.act_as_owner();
select ok(not tests.can_as('anon', $$select public.my_access()$$), 'anon cannot call my_access()');

-- Who has nothing -------------------------------------------------------------------------

select is((select private.current_tiers() from (select tests.act_as('invited')) x), '{}'::public.tier[],
  'positions grant nothing until the invitation is accepted');
select tests.act_as_owner();
select is((select private.current_tiers() from (select tests.act_as('deactivated')) x), '{}'::public.tier[],
  'a deactivated member holds no tiers, even with a valid JWT');
select tests.act_as_owner();
select is((select private.current_tiers() from (select tests.act_as('nopos')) x), '{}'::public.tier[],
  'an active member with no positions holds no tiers');
select tests.act_as_owner();
select ok(not tests.can_as('nopos', $$select 1 from public.initiatives$$), 'and reads no records');
select ok(tests.can_as('nopos', $$select 1 from public.members where id = tests.id('member:nopos')$$),
  'but can read their own member row');

-- Current means assigned_at <= now() and not ended.
select tests.assign('nopos', 'caucus');
select ok(tests.can_as('nopos', $$select 1 from public.initiatives$$), 'a new position grants access at once');
update public.member_positions set ended_at = now() where id = tests.id('assignment:nopos');
select ok(not tests.can_as('nopos', $$select 1 from public.initiatives$$), 'ending the position removes it at once');
insert into public.member_positions (member_id, position_id, assigned_at)
values (tests.id('member:nopos'), tests.id('position:caucus'), now() + interval '1 day');
select ok(not tests.can_as('nopos', $$select 1 from public.initiatives$$), 'a position starting tomorrow grants nothing today');
insert into public.member_positions (member_id, position_id, assigned_at, ended_at)
values (tests.id('member:nopos'), tests.id('position:president'), now() - interval '2 days', now() + interval '1 day');
select ok(tests.can_as('nopos', $$select 1 from public.invitations$$), 'an assignment that ends tomorrow still counts today');

-- Moving a position to another tier changes access immediately (D1, task 1.3) ---------------

select ok(tests.can_as('senator', $$insert into public.initiatives (title, description, category_id, status_id, target_date)
  values ('Before', 'd', tests.id('category:other'), tests.id('status:proposed'), current_date + 30)$$),
  'a Caucus Senator can create an initiative');
select ok(not tests.can_as('senator', $$select 1 from public.invitations$$), 'but cannot see invitations');

-- Leadership moves Caucus Senator to the viewer tier through Settings (as themselves, under RLS).
select tests.act_as('leadership');
update public.positions set tier = 'viewer' where id = tests.id('position:caucus');
select tests.act_as_owner();
select is((select tier from public.positions where id = tests.id('position:caucus')), 'viewer'::public.tier,
  'Leadership changed the position''s tier');
select is((select private.current_tiers() from (select tests.act_as('senator')) x), array['viewer']::public.tier[],
  'the holder''s next statement sees the new tier');
select tests.act_as_owner();
select ok(not tests.can_as('senator', $$insert into public.initiatives (title, description, category_id, status_id, target_date)
  values ('After', 'd', tests.id('category:other'), tests.id('status:proposed'), current_date + 30)$$),
  'the holder can no longer create initiatives');
select ok(not tests.can_as('senator', $$update public.initiatives set notes = 'x' where id = tests.id('ini_own:senator')$$),
  'nor edit the initiative they originated');
select ok(tests.can_as('senator', $$select 1 from public.initiatives where id = tests.id('ini_own:senator')$$),
  'but still reads records as a Viewer');
select ok(not tests.can_as('other', $$insert into public.contacts (full_name) values ('x')$$),
  'every holder of the position is affected (another Caucus Senator)');

select tests.act_as('leadership');
update public.positions set tier = 'leadership' where id = tests.id('position:caucus');
select tests.act_as_owner();
select ok(tests.can_as('senator', $$select 1 from public.invitations$$),
  'moved to Leadership, the same member now sees invitations');
select ok(tests.can_as('senator', $$update public.initiatives set notes = 'x' where id = tests.id('ini_ss')$$),
  'and edits any initiative');

select tests.act_as('leadership');
update public.positions set tier = 'senator' where id = tests.id('position:caucus');
select tests.act_as_owner();
select ok(not tests.can_as('senator', $$select 1 from public.invitations$$), 'moved back, the access goes back');

-- A non-admin cannot move their own position up.
select ok(not tests.can_as('committee_lead', $$update public.positions set tier = 'leadership' where id = tests.id('position:chair')$$),
  'a Committee Lead cannot promote their own position');
select ok(not tests.can_as('senator', $$insert into public.member_positions (member_id, position_id)
  values (tests.id('member:senator'), tests.id('position:president'))$$),
  'a Senator cannot give themselves a Leadership position');

select * from finish();
rollback;
