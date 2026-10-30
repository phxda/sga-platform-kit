-- =====================================================================================
-- Phase 1 review fixes (task 1.R).
--   1. The abandon / originator guard decides by the session's JWT, not current_user.
--   2. Once a document is attached to a record, only Leadership deletes or replaces its file.
--   3. Re-inviting someone replaces the positions chosen the first time.
-- =====================================================================================


-- 1. Guard: current_user is 'postgres' inside any security definer function, so it can't
-- tell a seed from a signed-in person's request. The JWT can. A session with no signed-in
-- user (seeds, migrations, imports run as postgres) or with the service role (the job) is
-- trusted; any request carrying a user's JWT is checked, even inside a security definer
-- function or trigger. auth.uid() reads request.jwt.claims, which a client cannot set.
create or replace function private.guard_initiative_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old_kind public.status_kind;
  v_new_kind public.status_kind;
  v_member uuid;
begin
  if (select auth.uid()) is null or (select auth.role()) = 'service_role' then
    return new;
  end if;

  v_member := private.current_member_id();
  v_new_kind := private.initiative_status_kind(new.status_id);

  if tg_op = 'INSERT' then
    if v_new_kind = 'discontinued'
       and not (private.has_capability('abandon_any_initiative')
                or (private.has_capability('abandon_own_initiative') and new.originating_member_id = v_member)) then
      raise exception 'Only the person who started an initiative, or SGA leadership, can mark it abandoned'
        using errcode = 'SG008', hint = 'abandon_not_allowed';
    end if;
    return new;
  end if;

  v_old_kind := private.initiative_status_kind(old.status_id);
  if (v_old_kind = 'discontinued') is distinct from (v_new_kind = 'discontinued')
     and not private.can_abandon_initiative(old.id) then
    raise exception 'Only the person who started this initiative, or SGA leadership, can mark it abandoned or reopen it'
      using errcode = 'SG008', hint = 'abandon_not_allowed';
  end if;

  if new.originating_member_id is distinct from old.originating_member_id
     and not private.has_capability('edit_any_initiative') then
    raise exception 'Only SGA leadership can change who started an initiative'
      using errcode = 'SG009', hint = 'forbidden_change';
  end if;

  return new;
end
$$;


-- 2. Storage: replace or delete a file. Attached documents are shared record evidence, so
-- their files are kept unless Leadership removes them (D7: nothing is hard-deleted).
create or replace function private.can_manage_document_object(p_name text, p_owner_id text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_folder uuid := private.document_folder_id(p_name);
  v_uploader uuid;
begin
  if v_member is null or v_folder is null then
    return false;
  end if;
  if private.has_capability('edit_any_record') then
    return true;
  end if;
  select d.uploaded_by into v_uploader from public.documents d where d.id = v_folder;
  if found then
    return v_uploader = v_member
      and private.has_capability('log_records')
      and not private.document_is_attached(v_folder);
  end if;
  return p_owner_id = (select auth.uid())::text;
end
$$;


-- 3. Re-invite: the positions picked now replace those from the earlier, expired invitation.
-- Only members still in 'invited' status get here, so ending their old assignments removes
-- nothing anyone has used.
create or replace function public.invite_member(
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
    -- End the earlier choices that are not chosen again.
    update public.member_positions mp
      set ended_at = greatest(now(), mp.assigned_at)
      where mp.member_id = v_member.id and mp.ended_at is null
        and not exists (
          select 1 from jsonb_array_elements(p_positions) e
          where (e ->> 'positionId')::uuid = mp.position_id
            and nullif(e ->> 'committeeId', '')::uuid is not distinct from mp.committee_id
            and nullif(e ->> 'classYear', '')::smallint is not distinct from mp.class_year
        );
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
