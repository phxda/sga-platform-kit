-- Task 1.4: the one-off script that creates the first Leadership member (ARCHITECTURE.md
-- section 4, step 8) works on a database with no administrators, and refuses otherwise.
begin;
\ir fixtures/empty-catalog.psql
select plan(7);

insert into public.positions (name, position_group, tier) values ('President', 'executive', 'leadership');
-- BEGIN COPY of supabase/bootstrap/first-leader.sql (the CLI mounts only this folder; src/lib/bootstrap-script.test.ts keeps the copy identical)
create function pg_temp.bootstrap_first_leader(p_email text, p_full_name text default null)
returns text
language plpgsql
as $$
declare
  v_email text := lower(btrim(p_email));
  v_position uuid;
  v_member uuid;
  v_token text;
  v_days integer;
begin
  if exists (
    select 1
    from public.members m
    join public.member_positions mp on mp.member_id = m.id and mp.ended_at is null
    join public.positions p on p.id = mp.position_id and p.tier = 'leadership'
    where m.status = 'active'
  ) then
    raise exception 'An active Leadership member already exists. Invite people from Settings > Members instead.';
  end if;

  select id into v_position from public.positions where name = 'President';
  if v_position is null then
    raise exception 'The President position does not exist. Seed the positions first.';
  end if;

  insert into public.members (email, full_name)
  values (v_email, nullif(btrim(p_full_name), ''))
  on conflict (email) do update set full_name = coalesce(excluded.full_name, public.members.full_name)
  returning id into v_member;

  insert into public.member_positions (member_id, position_id)
  select v_member, v_position
  where not exists (
    select 1 from public.member_positions
    where member_id = v_member and position_id = v_position and ended_at is null
  );

  update public.invitations set revoked_at = now()
  where member_id = v_member and accepted_at is null and revoked_at is null;

  v_token := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  select invitation_expiry_days into v_days from public.settings;
  insert into public.invitations (member_id, email, token_hash, expires_at)
  values (
    v_member, v_email,
    encode(extensions.digest(v_token, 'sha256'), 'hex'),
    now() + make_interval(days => coalesce(v_days, 14))
  );

  return '/invite/' || v_token;
end
$$;
-- END COPY

select matches(pg_temp.bootstrap_first_leader(' First.Leader@Example.edu ', 'First Leader'),
  '^/invite/[A-Za-z0-9_-]{43}$', 'returns an invite path with a 32-byte url-safe token');
select is((select status::text from public.members where email = 'first.leader@example.edu'), 'invited',
  'creates an invited member with a normalised email');
select is((select count(*) from public.member_positions mp join public.members m on m.id = mp.member_id
  where m.email = 'first.leader@example.edu'), 1::bigint, 'with the President position');
select is((select count(*) from public.invitations where email = 'first.leader@example.edu' and accepted_at is null),
  1::bigint, 'and one open invitation');

-- Running it again replaces the invitation instead of adding a second open one.
select matches(pg_temp.bootstrap_first_leader('first.leader@example.edu'), '^/invite/', 'can be run again');
select is((select count(*) from public.invitations where email = 'first.leader@example.edu' and revoked_at is null),
  1::bigint, 'leaving exactly one open invitation');

-- Once a Leadership member is active, it refuses.
insert into auth.users (id, instance_id, aud, role, email)
values ('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-000000000000', 'authenticated',
        'authenticated', 'first.leader@example.edu');
update public.members set status = 'active', activated_at = now(),
  user_id = '00000000-0000-0000-0000-0000000000aa' where email = 'first.leader@example.edu';
select throws_like($$select pg_temp.bootstrap_first_leader('second@example.edu')$$,
  'An active Leadership member already exists%', 'refuses when a Leadership member is already active');

select * from finish();
rollback;
