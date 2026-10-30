-- Bootstrap the first Leadership member (ARCHITECTURE.md section 4, step 8).
--
-- Invitations need a Leadership member to send them, so the very first one is created by a
-- person, once, in the Supabase SQL editor (docs/LAUNCH.md, task 10.6). Never run this
-- against a remote project from a build task.
--
--   1. Run this whole file. It defines a temporary function; nothing is changed yet.
--   2. Run:  select pg_temp.bootstrap_first_leader('president@jhu.edu', 'Full Name');
--      Run the file and the call in the same editor tab, because the function is temporary.
--   3. It returns a path like /invite/AbC...; open APP_URL plus that path. The link works
--      once, for the number of days in Settings (14 by default).
--
-- It refuses to run when an active Leadership member already exists, and when the
-- "President" position has not been seeded.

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
