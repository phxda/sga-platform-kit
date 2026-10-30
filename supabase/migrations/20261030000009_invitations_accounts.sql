-- =====================================================================================
-- Task 1.4: invitations and accounts (ARCHITECTURE.md section 4, D5).
--
-- Invite-only. Leadership invites with invite_member / resend_invitation /
-- revoke_invitation (security invoker: RLS requires `administer`, the functions also check
-- it so the refusal is a clear 42501). set_member_status and confirm_profile are security
-- definer because members' status and profile_confirmed_at have no client grant.
-- sign_in_check and public_branding are the only anonymous entry points besides the
-- calendar feed (5.7). lookup_invitation and accept_invitation are for the server's
-- redeem route (service role only); the invitee has no session until they run.
--
-- Messages raised with hint 'show' are written for people; src/lib/db-errors.ts shows them.
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- 1. Invite, resend, revoke (Leadership)
-- -------------------------------------------------------------------------------------

-- p_positions: [{ "positionId": uuid, "committeeId": uuid|null, "classYear": int|null }, ...]
-- The server generates the token and passes only its SHA-256 hex digest.
create function public.invite_member(
  p_email text,
  p_full_name text,
  p_positions jsonb,
  p_token_hash text
)
returns table (member_id uuid, invitation_id uuid, expires_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_me uuid := private.current_member_id();
  v_member public.members%rowtype;
  v_days integer;
  v_expires timestamptz;
  v_invitation uuid;
  v_item jsonb;
begin
  if not private.has_capability('administer') then
    raise exception 'Only SGA administrators can invite members.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address.' using errcode = '22023', hint = 'show';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid token hash.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_positions) is distinct from 'array' or jsonb_array_length(p_positions) = 0 then
    raise exception 'Choose at least one position.' using errcode = '22023', hint = 'show';
  end if;

  select * into v_member from public.members m where m.email = v_email for update;
  if found then
    if v_member.status <> 'invited' then
      raise exception '% is already a member.', v_email using errcode = '23505', hint = 'show';
    end if;
    if exists (
      select 1 from public.invitations i
      where i.member_id = v_member.id and i.accepted_at is null and i.revoked_at is null
        and i.expires_at > now()
    ) then
      raise exception '% already has an open invitation. Resend it instead.', v_email
        using errcode = '23505', hint = 'show';
    end if;
    -- An expired, unaccepted invitation is replaced by the new one.
    update public.invitations i
      set revoked_at = now(), revoked_by = v_me
      where i.member_id = v_member.id and i.accepted_at is null and i.revoked_at is null;
    if v_name is not null then
      update public.members m set full_name = v_name where m.id = v_member.id;
    end if;
  else
    insert into public.members (email, full_name) values (v_email, v_name)
    returning * into v_member;
  end if;

  for v_item in select * from jsonb_array_elements(p_positions) loop
    insert into public.member_positions (member_id, position_id, committee_id, class_year)
    select v_member.id,
           (v_item ->> 'positionId')::uuid,
           nullif(v_item ->> 'committeeId', '')::uuid,
           nullif(v_item ->> 'classYear', '')::smallint
    where not exists (
      select 1 from public.member_positions mp
      where mp.member_id = v_member.id
        and mp.position_id = (v_item ->> 'positionId')::uuid
        and mp.committee_id is not distinct from nullif(v_item ->> 'committeeId', '')::uuid
        and mp.class_year is not distinct from nullif(v_item ->> 'classYear', '')::smallint
        and mp.ended_at is null
    );
  end loop;

  select s.invitation_expiry_days into v_days from public.settings s;
  v_expires := now() + make_interval(days => coalesce(v_days, 14));

  insert into public.invitations (member_id, email, token_hash, expires_at)
  values (v_member.id, v_email, p_token_hash, v_expires)
  returning id into v_invitation;

  return query select v_member.id, v_invitation, v_expires;
end
$$;

-- Replaces the link: new token, a fresh expiry, send count bumped. An accepted or revoked
-- invitation can't be resent; an expired one can.
create function public.resend_invitation(p_invitation_id uuid, p_token_hash text)
returns table (invitation_id uuid, email text, expires_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  v_days integer;
  v_row public.invitations%rowtype;
begin
  if not private.has_capability('administer') then
    raise exception 'Only SGA administrators can resend invitations.' using errcode = '42501';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid token hash.' using errcode = '22023';
  end if;
  select s.invitation_expiry_days into v_days from public.settings s;
  update public.invitations i
    set token_hash = p_token_hash,
        expires_at = now() + make_interval(days => coalesce(v_days, 14)),
        last_sent_at = now(),
        send_count = i.send_count + 1
    where i.id = p_invitation_id and i.accepted_at is null and i.revoked_at is null
    returning * into v_row;
  if not found then
    raise exception 'That invitation can no longer be resent.' using errcode = 'P0002', hint = 'show';
  end if;
  return query select v_row.id, v_row.email, v_row.expires_at;
end
$$;

create function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not private.has_capability('administer') then
    raise exception 'Only SGA administrators can revoke invitations.' using errcode = '42501';
  end if;
  update public.invitations i
    set revoked_at = now(), revoked_by = private.current_member_id()
    where i.id = p_invitation_id and i.accepted_at is null and i.revoked_at is null;
  if not found then
    raise exception 'That invitation is not open.' using errcode = 'P0002', hint = 'show';
  end if;
end
$$;


-- -------------------------------------------------------------------------------------
-- 2. Deactivate and reactivate (Leadership)
-- -------------------------------------------------------------------------------------

-- Access ends at once: private.current_member_id() is null for anyone not active. Nothing
-- the member authored is touched. Reactivation is only for members who once accepted.
create function public.set_member_status(p_member_id uuid, p_status public.member_status)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.current_member_id();
  v_member public.members%rowtype;
begin
  if not private.has_capability('administer') then
    raise exception 'Only SGA administrators can change a member''s status.' using errcode = '42501';
  end if;
  select * into v_member from public.members m where m.id = p_member_id for update;
  if not found then
    raise exception 'That member does not exist.' using errcode = 'P0002', hint = 'show';
  end if;
  if p_member_id = v_me then
    raise exception 'You can''t change your own status.' using errcode = '22023', hint = 'show';
  end if;

  if p_status = 'deactivated' then
    if v_member.status = 'deactivated' then return; end if;
    update public.members m
      set status = 'deactivated', deactivated_at = now(), deactivated_by = v_me
      where m.id = p_member_id;
    -- An invitation that was never accepted dies with the member's access.
    update public.invitations i
      set revoked_at = now(), revoked_by = v_me
      where i.member_id = p_member_id and i.accepted_at is null and i.revoked_at is null;
  elsif p_status = 'active' then
    if v_member.status <> 'deactivated' or v_member.user_id is null then
      raise exception 'Only a deactivated member can be reactivated.' using errcode = '22023', hint = 'show';
    end if;
    update public.members m
      set status = 'active', deactivated_at = null, deactivated_by = null
      where m.id = p_member_id;
  else
    raise exception 'A member becomes active by accepting an invitation.' using errcode = '22023', hint = 'show';
  end if;
end
$$;


-- -------------------------------------------------------------------------------------
-- 3. First sign-in: confirm names (the caller's own row only)
-- -------------------------------------------------------------------------------------

create function public.confirm_profile(p_full_name text, p_preferred_name text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_full text := btrim(coalesce(p_full_name, ''));
  v_pref text := nullif(btrim(coalesce(p_preferred_name, '')), '');
  v_me uuid := private.current_member_id();
begin
  if v_me is null then
    raise exception 'Sign in to confirm your name.' using errcode = '42501';
  end if;
  if length(v_full) not between 1 and 120 then
    raise exception 'Enter your full name (up to 120 characters).' using errcode = '22023', hint = 'show';
  end if;
  if v_pref is not null and length(v_pref) > 120 then
    raise exception 'Preferred name can be up to 120 characters.' using errcode = '22023', hint = 'show';
  end if;
  update public.members m
    set full_name = v_full,
        preferred_name = v_pref,
        profile_confirmed_at = coalesce(m.profile_confirmed_at, now())
    where m.id = v_me;
end
$$;


-- -------------------------------------------------------------------------------------
-- 4. Anonymous entry points (5.7)
-- -------------------------------------------------------------------------------------

-- ok | not_invited | invitation_pending | deactivated. Returns the minimum, nothing else.
create function public.sign_in_check(p_email text)
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case m.status
      when 'active' then 'ok'
      when 'deactivated' then 'deactivated'
      else case
        when exists (
          select 1 from public.invitations i
          where i.member_id = m.id and i.accepted_at is null and i.revoked_at is null
        ) then 'invitation_pending'
        else 'not_invited'
      end
    end
    from public.members m
    where m.email = lower(btrim(coalesce(p_email, '')))
  ), 'not_invited')
$$;

-- The logo's path in the public branding bucket, or null for the "SGA LOGO" placeholder.
create function public.public_branding()
returns text
language sql stable security definer
set search_path = ''
as $$
  select s.logo_path from public.settings s
$$;


-- -------------------------------------------------------------------------------------
-- 5. Redeeming an invitation link (service role only)
-- -------------------------------------------------------------------------------------

-- state: ok | invalid (unknown or revoked) | expired | used (already accepted).
create function public.lookup_invitation(p_token_hash text)
returns table (state text, member_id uuid, invitation_id uuid, email text, auth_user_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select
    case
      when i.revoked_at is not null then 'invalid'
      when i.accepted_at is not null then 'used'
      when i.expires_at < now() then 'expired'
      else 'ok'
    end,
    i.member_id,
    i.id,
    i.email,
    (select u.id from auth.users u where lower(u.email) = i.email limit 1)
  from public.invitations i
  where i.token_hash = p_token_hash
$$;

-- Activates the invited member and marks the invitation accepted, in one transaction.
-- Returns false when the invitation is no longer open (a double click, or a revoke that
-- landed first), so the caller doesn't create a session.
create function public.accept_invitation(p_token_hash text, p_user_id uuid)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv public.invitations%rowtype;
begin
  select * into v_inv from public.invitations i
    where i.token_hash = p_token_hash and i.accepted_at is null and i.revoked_at is null
      and i.expires_at >= now()
    for update;
  if not found then return false; end if;

  update public.members m
    set user_id = p_user_id, status = 'active', activated_at = now()
    where m.id = v_inv.member_id and m.status = 'invited';
  if not found then return false; end if;

  update public.invitations i set accepted_at = now() where i.id = v_inv.id;
  return true;
end
$$;


-- -------------------------------------------------------------------------------------
-- 6. Grants. Everything starts closed; each function names who may run it.
-- -------------------------------------------------------------------------------------

revoke execute on function
  public.invite_member(text, text, jsonb, text),
  public.resend_invitation(uuid, text),
  public.revoke_invitation(uuid),
  public.set_member_status(uuid, public.member_status),
  public.confirm_profile(text, text),
  public.sign_in_check(text),
  public.public_branding(),
  public.lookup_invitation(text),
  public.accept_invitation(text, uuid)
from public, anon, authenticated;

grant execute on function
  public.invite_member(text, text, jsonb, text),
  public.resend_invitation(uuid, text),
  public.revoke_invitation(uuid),
  public.set_member_status(uuid, public.member_status),
  public.confirm_profile(text, text)
to authenticated;

grant execute on function public.sign_in_check(text), public.public_branding() to anon, authenticated;

grant execute on function public.lookup_invitation(text), public.accept_invitation(text, uuid) to service_role;
