-- Task 1.3: initiatives and their child records (ARCHITECTURE.md 5.3, 5.8): who creates,
-- who edits through which route, the D7 abandon guard (SG008) on every route, the
-- originator guard (SG009), owners, progress updates, blockers and update requests.
begin;
\ir fixtures/rls.psql
select plan(63);

-- Create (D2) ------------------------------------------------------------------------------

select ok(not tests.can_as('senator', $$insert into public.initiatives (title, description, originating_member_id,
  category_id, status_id, target_date) values ('On behalf', 'd', tests.id('member:other'), tests.id('category:other'),
  tests.id('status:proposed'), current_date + 30)$$), 'a Senator cannot create an initiative in someone else''s name');
select ok(tests.can_as('leadership', $$insert into public.initiatives (title, description, originating_member_id,
  category_id, status_id, target_date) values ('On behalf', 'd', tests.id('member:other'), tests.id('category:other'),
  tests.id('status:proposed'), current_date + 30)$$), 'Leadership can record an initiative for another member');
select tests.act_as('senator');
insert into public.initiatives (title, description, category_id, status_id, target_date)
values ('Defaulted', 'd', tests.id('category:other'), tests.id('status:proposed'), current_date + 30);
select tests.act_as_owner();
select is((select originating_member_id from public.initiatives where title = 'Defaulted'), tests.id('member:senator'),
  'the originator defaults to the signed-in member');
select ok(not tests.can_as('executive', $$insert into public.initiatives (title, description, category_id, status_id, target_date)
  values ('Exec idea', 'd', tests.id('category:other'), tests.id('status:proposed'), current_date + 30)$$),
  'the Executive tier cannot create initiatives (D1, D2)');

-- Edit routes ----------------------------------------------------------------------------------

-- Supporter (member).
insert into public.initiative_owners (initiative_id, role, member_id)
values (tests.id('ini_other'), 'supporter', tests.id('member:senator'));
select ok(tests.can_as('senator', $$update public.initiatives set progress_summary = 'Moving' where id = tests.id('ini_other')$$),
  'a supporting member can edit');
-- Executive listed as an owner still cannot.
insert into public.initiative_owners (initiative_id, role, member_id)
values (tests.id('ini_other'), 'supporter', tests.id('member:executive'));
select ok(not tests.can_as('executive', $$update public.initiatives set notes = 'x' where id = tests.id('ini_other')$$),
  'an Executive-tier supporter cannot edit (5.2 note 1)');
select ok(not tests.can_as('viewer', $$update public.initiatives set notes = 'x' where id = tests.id('ini_own:viewer')$$),
  'a Viewer cannot edit even an initiative they are recorded as originating');

-- Member of an owner committee (roster).
select ok(not tests.can_as('senator', $$update public.initiatives set notes = 'x' where id = tests.id('ini_ss')$$),
  'before joining Student Services, a Senator cannot edit its initiative');
insert into public.committee_memberships (committee_id, member_id)
values (tests.id('committee:ss'), tests.id('member:senator'));
select ok(tests.can_as('senator', $$update public.initiatives set notes = 'x' where id = tests.id('ini_ss')$$),
  'a member of the owning committee can edit it');
select ok(not tests.can_as('senator', $$update public.initiatives set status_id = tests.id('status:abandoned'),
  outcome_id = tests.id('outcome:useful'), outcome_explanation = 'x' where id = tests.id('ini_ss')$$),
  'but cannot abandon it (D7)');
update public.committee_memberships set left_at = now() where member_id = tests.id('member:senator');
select ok(not tests.can_as('senator', $$update public.initiatives set notes = 'x' where id = tests.id('ini_ss')$$),
  'leaving the committee ends that right at once');

-- Committee Lead: category, lead committee or supporting committee.
select ok(tests.can_as('committee_lead', $$update public.initiatives set notes = 'x' where id = tests.id('ini_aa')$$),
  'a Committee Lead edits an initiative in their committee''s category');
insert into public.initiative_owners (initiative_id, role, committee_id)
values (tests.id('ini_led:viewer'), 'supporter', tests.id('committee:aa'));
select ok(tests.can_as('committee_lead', $$update public.initiatives set notes = 'x' where id = tests.id('ini_led:viewer')$$),
  'and one their committee supports');
select ok(tests.can_as('committee_lead', $$update public.initiatives set category_id = tests.id('category:ss')
  where id = tests.id('ini_aa')$$),
  'a Committee Lead may recategorize their committee''s initiative (it then leaves their scope)');
select ok(not tests.can_as('lead_ss', $$update public.initiatives set notes = 'x' where id = tests.id('ini_aa')$$),
  'another committee''s lead cannot edit it');
update public.member_positions set ended_at = now() where id = tests.id('assignment:committee_lead');
select ok(not tests.can_as('committee_lead', $$update public.initiatives set notes = 'x' where id = tests.id('ini_aa')$$),
  'when the chair position ends, so does the committee right');
update public.member_positions set ended_at = null where id = tests.id('assignment:committee_lead');

select ok(not tests.can_as('senator', $$update public.initiatives set notes = 'x' where id = tests.id('ini_aa')$$),
  'a Senator cannot edit an initiative they neither originated nor own');

-- Abandon guard (D7, SG008) on every route ----------------------------------------------------------

-- Status field / kanban drop by a lead who did not originate: the guard fires first, even
-- before the outcome rule.
select throws_ok($$select tests.run_as('senator', $q$update public.initiatives set status_id = tests.id('status:abandoned') where id = tests.id('ini_led:senator')$q$)$$,
  'SG008', null, 'a lead who did not originate cannot drop it on the Abandoned column');
select throws_ok($$select tests.run_as('senator', $q$update public.initiatives set status_id = tests.id('status:abandoned'), outcome_id = tests.id('outcome:useful'),
    outcome_explanation = 'We stopped' where id = tests.id('ini_led:senator')$q$)$$,
  'SG008', null, '...nor set the status with an outcome and explanation');
select throws_ok($$select tests.run_as('committee_lead', $q$update public.initiatives set status_id = tests.id('status:abandoned'), outcome_id = tests.id('outcome:useful'),
    outcome_explanation = 'We stopped' where id = tests.id('ini_aa')$q$)$$,
  'SG008', null, 'a Committee Lead cannot abandon their committee''s initiative they did not originate');

-- Leaving a discontinued kind (reopening).
update public.initiatives set status_id = tests.id('status:abandoned'), outcome_id = tests.id('outcome:useful'),
  outcome_explanation = 'Stopped' where id = tests.id('ini_led:senator');
select throws_ok($$select tests.run_as('senator', $q$update public.initiatives set status_id = tests.id('status:active') where id = tests.id('ini_led:senator')$q$)$$,
  'SG008', null, 'a non-originating lead cannot reopen an abandoned initiative');
select ok(tests.can_as('senator', $$update public.initiatives set lessons_learned = 'Ask earlier'
  where id = tests.id('ini_led:senator')$$), 'but can still edit its other fields');

-- Moving between two discontinued statuses is not entering or leaving.
insert into public.initiative_statuses (label, kind) values ('Withdrawn', 'discontinued');
select ok(tests.can_as('senator', $$update public.initiatives set status_id =
  (select id from public.initiative_statuses where label = 'Withdrawn') where id = tests.id('ini_led:senator')$$),
  'a lead may move it between two discontinued statuses');

-- Originators and Leadership.
update public.initiatives set status_id = tests.id('status:abandoned'), outcome_id = tests.id('outcome:useful'),
  outcome_explanation = 'Stopped' where id = tests.id('ini_own:senator');
select ok(tests.can_as('senator', $$update public.initiatives set status_id = tests.id('status:active')
  where id = tests.id('ini_own:senator')$$), 'the originator reopens their own initiative');
select ok(tests.can_as('senator', $$insert into public.initiatives (title, description, category_id, status_id,
  outcome_id, outcome_explanation, target_date) values ('Born abandoned', 'd', tests.id('category:other'),
  tests.id('status:abandoned'), tests.id('outcome:useful'), 'Recorded late', current_date)$$),
  'a Senator may record their own initiative as already abandoned');
select ok(not tests.can_as('senator', $$insert into public.initiatives (title, description, originating_member_id,
  category_id, status_id, outcome_id, outcome_explanation, target_date) values ('x', 'd', tests.id('member:other'),
  tests.id('category:other'), tests.id('status:abandoned'), tests.id('outcome:useful'), 'x', current_date)$$),
  'but not someone else''s');
select ok(tests.can_as('leadership', $$update public.initiatives set status_id = tests.id('status:abandoned'),
  outcome_id = tests.id('outcome:useful'), outcome_explanation = 'Leadership closed it' where id = tests.id('ini_ss')$$),
  'Leadership abandons any initiative');

-- Completing needs only edit rights.
select ok(tests.can_as('senator', $$update public.initiatives set status_id = tests.id('status:done'),
  outcome_id = tests.id('outcome:success'), outcome_explanation = 'Delivered' where id = tests.id('ini_other')$$),
  'a supporting Senator can mark it Completed');
select throws_ok($$select tests.run_as('senator', $q$update public.initiatives set status_id = tests.id('status:done') where id = tests.id('ini_other')$q$)$$,
  'SG001', null, 'completing still needs an outcome (task 1.2 rule, unchanged)');

-- Trusted roles: seeds and definer RPCs are not blocked by the guard.
select lives_ok($$update public.initiatives set status_id = tests.id('status:abandoned'), outcome_id = tests.id('outcome:useful'),
  outcome_explanation = 'Imported' where id = tests.id('ini_led:viewer')$$,
  'postgres (seeds, imports, security definer RPCs) is not blocked by the guard');

-- A security definer function runs as postgres but for the signed-in caller: the guard must
-- still see the caller (task 1.R), whether it updates or inserts.
create function tests.definer_abandon(p_id uuid) returns void language plpgsql security definer
set search_path = '' as $$
begin
  update public.initiatives set status_id = tests.id('status:abandoned'), outcome_id = tests.id('outcome:useful'),
    outcome_explanation = 'Via definer' where id = p_id;
end
$$;
grant execute on function tests.definer_abandon(uuid) to authenticated;
select throws_ok($$select tests.run_as('senator', $q$select tests.definer_abandon(tests.id('ini_ss'))$q$)$$,
  'SG008', null, 'a security definer function cannot abandon for a non-owner Senator');
select lives_ok($$select tests.run_as('leadership', $q$select tests.definer_abandon(tests.id('ini_ss'))$q$)$$,
  'but the same function works for Leadership');

-- Originator guard (SG009) ------------------------------------------------------------------------

select throws_ok($$select tests.run_as('senator', $q$update public.initiatives set originating_member_id = tests.id('member:other') where id = tests.id('ini_own:senator')$q$)$$,
  'SG009', null, 'an originator cannot hand the initiative''s origin to someone else');
select throws_ok($$select tests.run_as('committee_lead', $q$update public.initiatives set originating_member_id = tests.id('member:committee_lead') where id = tests.id('ini_aa')$q$)$$,
  'SG009', null, 'a Committee Lead cannot claim an initiative by becoming its originator');
select ok(tests.can_as('leadership', $$update public.initiatives set originating_member_id = tests.id('member:senator')
  where id = tests.id('ini_aa')$$), 'Leadership can correct the originator');

-- Nothing is deleted (D7) and system columns are not writable ----------------------------------------

select ok(not tests.can_as('leadership', $$delete from public.initiatives where id = tests.id('ini_other')$$),
  'Leadership cannot delete an initiative');
select ok(not tests.can_as('senator', $$delete from public.initiatives where id = tests.id('ini_own:senator')$$),
  'nor can its originator');
select ok(not tests.can_as('leadership', $$update public.initiatives set ref = 'INI-9999' where id = tests.id('ini_other')$$),
  'nobody can change a ref');
select ok(not tests.can_as('leadership', $$update public.initiatives set created_by = tests.id('member:leadership')
  where id = tests.id('ini_other')$$), 'nobody can rewrite created_by');
select ok(not tests.can_as('leadership', $$update public.initiatives set last_update_at = now() + interval '1 year'
  where id = tests.id('ini_other')$$), 'nobody can fake the last-update clock (D6)');
select ok(not tests.can_as('leadership', $$update public.initiatives set closed_at = now() where id = tests.id('ini_other')$$),
  'closed_at is system-maintained');

-- Owners -------------------------------------------------------------------------------------------

select ok(tests.can_as('senator', $$insert into public.initiative_owners (initiative_id, role, member_id)
  values (tests.id('ini_own:senator'), 'supporter', tests.id('member:other'))$$), 'an editor adds a supporter');
select ok(tests.can_as('senator', $$update public.initiative_owners set role = 'supporter'
  where initiative_id = tests.id('ini_own:senator')$$), 'an editor changes an owner''s role');
select ok(tests.can_as('senator', $$delete from public.initiative_owners where initiative_id = tests.id('ini_own:senator')$$),
  'an editor removes an owner');
select ok(not tests.can_as('senator', $$insert into public.initiative_owners (initiative_id, role, member_id)
  values (tests.id('ini_aa'), 'supporter', tests.id('member:senator'))$$),
  'a Senator cannot add themselves to an initiative they cannot edit');
select ok(not tests.can_as('committee_lead', $$insert into public.initiative_owners (initiative_id, role, committee_id)
  values (tests.id('ini_ss'), 'supporter', tests.id('committee:aa'))$$),
  'a Committee Lead cannot gain an initiative by adding their committee as a supporter');
select ok(not tests.can_as('senator', $$delete from public.initiative_owners where initiative_id = tests.id('ini_aa')$$),
  'a non-editor cannot remove owners');
select ok(not tests.can_as('executive', $$insert into public.initiative_owners (initiative_id, role, member_id)
  values (tests.id('ini_led:executive'), 'supporter', tests.id('member:other'))$$),
  'an Executive-tier lead cannot change owners');

-- Progress updates --------------------------------------------------------------------------------

select ok(tests.can_as('senator', $$insert into public.progress_updates (initiative_id, body)
  values (tests.id('ini_own:senator'), 'Met the registrar')$$), 'an editor posts a progress update');
select ok(not tests.can_as('senator', $$insert into public.progress_updates (initiative_id, body)
  values (tests.id('ini_aa'), 'Not mine')$$), 'a non-editor cannot');
select ok(not tests.can_as('executive', $$insert into public.progress_updates (initiative_id, body)
  values (tests.id('ini_led:executive'), 'Exec update')$$), 'the Executive tier cannot post updates, even as lead');
insert into public.progress_updates (initiative_id, body, author_id)
values (tests.id('ini_own:senator'), 'Original text', tests.id('member:senator'));
select ok(tests.can_as('senator', $$update public.progress_updates set body = 'Fixed typo', edited_at = now()
  where body = 'Original text'$$), 'the author edits their update');
select ok(not tests.can_as('leadership', $$update public.progress_updates set body = 'Rewritten' where body = 'Original text'$$),
  'nobody else edits it, Leadership included');
select ok(not tests.can_as('senator', $$update public.progress_updates set author_id = tests.id('member:other')
  where body = 'Original text'$$), 'the author cannot be changed');
select ok(not tests.can_as('senator', $$delete from public.progress_updates where body = 'Original text'$$),
  'updates are never deleted');

-- Blockers ----------------------------------------------------------------------------------------

select ok(tests.can_as('senator', $$insert into public.blockers (initiative_id, description, needs_leadership_attention)
  values (tests.id('ini_own:senator'), 'Waiting on budget', true)$$), 'an editor raises a blocker');
select ok(not tests.can_as('executive', $$insert into public.blockers (initiative_id, description)
  values (tests.id('ini_led:executive'), 'Stuck')$$), 'the Executive tier cannot');
insert into public.blockers (initiative_id, description) values (tests.id('ini_aa'), 'Room booking');
select ok(tests.can_as('committee_lead', $$update public.blockers set resolved_at = now(), resolution_note = 'Booked'
  where initiative_id = tests.id('ini_aa')$$), 'the committee''s lead resolves it');
select ok(not tests.can_as('senator', $$update public.blockers set resolved_at = now()
  where initiative_id = tests.id('ini_aa')$$), 'a non-editor cannot');

-- Update requests (5.3) ---------------------------------------------------------------------------

insert into public.initiative_owners (initiative_id, role, committee_id)
values (tests.id('ini_other'), 'supporter', tests.id('committee:aa'));
select ok(tests.can_as('committee_lead', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_other'))$$), 'a Committee Lead requests an update on an initiative their committee supports');
select ok(not tests.can_as('senator', $$insert into public.update_requests (initiative_id)
  values (tests.id('ini_own:senator'))$$), 'a Senator cannot request updates, even on their own initiative');
insert into public.update_requests (initiative_id, requested_by) values (tests.id('ini_aa'), tests.id('member:leadership'));
select ok(not tests.can_as('leadership', $$update public.update_requests set resolved_at = now()
  where initiative_id = tests.id('ini_aa')$$), 'requests are resolved by the system, not edited');
select ok(not tests.can_as('leadership', $$delete from public.update_requests where initiative_id = tests.id('ini_aa')$$),
  'nor deleted');

select * from finish();
rollback;
