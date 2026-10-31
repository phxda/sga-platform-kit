-- Task 5.4: the private calendar link. reset_calendar_token stores only a hash and replaces
-- the old one; calendar_feed(token) is open to anon, returns only the token owner's own items
-- (tasks, initiatives they lead or support, meetings they ran or joined), and a reset,
-- unknown or deactivated token returns nothing. Members read only their own link record.
begin;
\ir fixtures/rls.psql
select plan(23);

-- Entry points -------------------------------------------------------------------------------
select tests.act_as('anon');
select throws_ok($$ select public.reset_calendar_token() $$, '42501', null, 'anon cannot create a link');
select tests.act_as_owner();
select is(public.calendar_feed('nope'), null, 'a malformed token returns nothing');
select is(public.calendar_feed(repeat('0', 64)), null, 'an unknown token returns nothing');

-- Create and replace ------------------------------------------------------------------------------
select tests.act_as('senator');
create temp table tok on commit drop as select public.reset_calendar_token() as t;
grant select on tok to public;
select tests.act_as_owner();
select matches((select t from tok), '^[0-9a-f]{64}$', 'the token is 64 hex characters');
-- (the fixture already holds a link record for member 'other')
select is((select count(*) from public.calendar_feeds where member_id = tests.id('member:senator')), 1::bigint, 'one link record');
select is((select token_hash from public.calendar_feeds where member_id = tests.id('member:senator')), encode(extensions.digest((select t from tok), 'sha256'), 'hex'),
  'which stores the SHA-256 hash');
select isnt((select token_hash from public.calendar_feeds where member_id = tests.id('member:senator')), (select t from tok), 'never the token itself');

-- RLS ------------------------------------------------------------------------------------------------
select is(tests.count_as('senator', 'select count(*) from public.calendar_feeds'), 1::bigint, 'the owner reads their link record');
select is(tests.count_as('other', 'select count(*) from public.calendar_feeds'), 1::bigint, 'another member reads only their own, not the senator''s');
select is(tests.count_as('leadership', 'select count(*) from public.calendar_feeds'), 0::bigint, 'nor does Leadership');
select is(tests.count_as('viewer', 'select count(*) from public.calendar_feeds'), 0::bigint, 'nor a Viewer');
select ok(not tests.can_as('senator', $$ update public.calendar_feeds set token_hash = 'x' $$), 'the owner cannot write it directly');
select ok(not tests.can_as('senator', $$ delete from public.calendar_feeds $$), 'or delete it');

-- What the feed holds ---------------------------------------------------------------------------------
insert into public.communication_channels (label, kind) values ('Meeting', 'meeting');
update public.communications set channel_id = (select id from public.communication_channels where kind = 'meeting')
  where id in (tests.id('com_own:senator'), tests.id('com_other'), tests.id('com_own:viewer'));
insert into public.communication_participants (communication_id, member_id)
  values (tests.id('com_other'), tests.id('member:senator'));
insert into public.initiative_owners (initiative_id, role, member_id)
  values (tests.id('ini_other'), 'supporter', tests.id('member:senator'));

select tests.act_as('anon');
create temp table feed on commit drop as select public.calendar_feed((select t from tok)) as j;
grant select on feed to public;
select tests.act_as_owner();
select is((select j ->> 'member' from feed), (select display_name from public.members where id = tests.id('member:senator')),
  'the feed names its owner');
select ok(exists (select 1 from feed, jsonb_array_elements(j -> 'items') i where i ->> 'title' = 'Standalone task of senator' and i ->> 'kind' = 'task'),
  'it holds the owner''s task');
select ok(not exists (select 1 from feed, jsonb_array_elements(j -> 'items') i where i ->> 'title' = 'Standalone task of other'),
  'not someone else''s task');
select ok(exists (select 1 from feed, jsonb_array_elements(j -> 'items') i where i ->> 'kind' = 'initiative' and i ->> 'ref' = (select ref from public.initiatives where id = tests.id('ini_other'))),
  'it holds the target date of an initiative the owner supports');
select ok(not exists (select 1 from feed, jsonb_array_elements(j -> 'items') i where i ->> 'kind' = 'initiative' and i ->> 'ref' = (select ref from public.initiatives where id = tests.id('ini_aa'))),
  'not one they have no part in');
select is((select count(*) from feed, jsonb_array_elements(j -> 'items') i where i ->> 'kind' = 'meeting'), 2::bigint,
  'it holds the meetings they ran or joined, and not others''');
select ok(not exists (select 1 from feed, jsonb_array_elements(j -> 'items') i where i ->> 'title' = 'Meeting logged by viewer'),
  'such as the Viewer''s');
select isnt((select last_accessed_at from public.calendar_feeds where member_id = tests.id('member:senator')), null, 'reading the feed stamps last_accessed_at');

-- Reset invalidates the old link -----------------------------------------------------------------------
select tests.act_as('senator');
create temp table tok2 on commit drop as select public.reset_calendar_token() as t;
grant select on tok2 to public;
select tests.act_as_owner();
select is(public.calendar_feed((select t from tok)), null, 'after a reset the old token returns nothing');
select isnt(public.calendar_feed((select t from tok2)), null, 'and the new one works');

select * from finish();
rollback;
