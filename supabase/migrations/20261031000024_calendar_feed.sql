-- =====================================================================================
-- Task 5.4: the private calendar link (D10; ARCHITECTURE.md section 12).
--
--   public.reset_calendar_token()  security definer, authenticated only. Stores the SHA-256
--       hash of a fresh random token for the signed-in member (replacing any earlier hash, so
--       the old link stops working at once) and returns the raw token once.
--   public.calendar_feed(p_token)  security definer, granted to anon. Resolves an active member
--       by token hash, stamps last_accessed_at, and returns only that member's own items as one
--       jsonb document: their open and done tasks and follow-ups, the target dates of
--       initiatives they lead or support that are still open, and the meetings they were
--       responsible for or took part in. An unknown token (or a deactivated member) returns null.
-- No service role is involved.
-- =====================================================================================

create function public.reset_calendar_token()
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_token text;
begin
  if v_member is null then
    raise exception 'Not signed in as an active member' using errcode = '42501';
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.calendar_feeds (member_id, token_hash, created_at, last_accessed_at)
  values (v_member, encode(extensions.digest(v_token, 'sha256'), 'hex'), now(), null)
  on conflict (member_id) do update
    set token_hash = excluded.token_hash, created_at = excluded.created_at, last_accessed_at = null;
  return v_token;
end
$$;

create function public.calendar_feed(p_token text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_member public.members%rowtype;
  v_today date := private.app_today(now());
  v_items jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select m.* into v_member
  from public.calendar_feeds f
  join public.members m on m.id = f.member_id
  where f.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and m.status = 'active';
  if not found then
    return null;
  end if;
  update public.calendar_feeds set last_accessed_at = now() where member_id = v_member.id;

  select coalesce(jsonb_agg(i order by i ->> 'date', i ->> 'uid'), '[]'::jsonb) into v_items
  from (
    select jsonb_build_object(
      'uid', 'task-' || t.id, 'kind', 'task', 'ref', t.ref, 'date', t.due_date,
      'title', t.title, 'description', t.details, 'done', t.status = 'done',
      'path', '/calendar') as i
    from public.tasks t
    where t.owner_id = v_member.id and t.status <> 'cancelled' and t.due_date >= v_today - 60
    union all
    select jsonb_build_object(
      'uid', 'initiative-' || ini.id, 'kind', 'initiative', 'ref', ini.ref, 'date', ini.target_date,
      'title', ini.title || ' (target date)', 'description', ini.progress_summary, 'done', false,
      'path', '/initiatives/' || ini.ref)
    from public.initiatives ini
    join public.initiative_statuses s on s.id = ini.status_id
    where s.kind not in ('done', 'discontinued')
      and exists (select 1 from public.initiative_owners o
                  where o.initiative_id = ini.id and o.member_id = v_member.id)
    union all
    select jsonb_build_object(
      'uid', 'meeting-' || c.id, 'kind', 'meeting', 'ref', c.ref,
      'date', (c.occurred_at at time zone 'America/New_York')::date,
      'starts_at', c.occurred_at, 'title', c.subject, 'description', c.summary, 'done', false,
      'path', '/communications/' || c.ref)
    from public.communications c
    join public.communication_channels ch on ch.id = c.channel_id
    where ch.kind = 'meeting'
      and c.occurred_at >= now() - interval '60 days'
      and (c.responsible_member_id = v_member.id
           or exists (select 1 from public.communication_participants p
                      where p.communication_id = c.id and p.member_id = v_member.id))
  ) x;

  return jsonb_build_object('member', v_member.display_name, 'items', v_items);
end
$$;

revoke execute on function public.reset_calendar_token(), public.calendar_feed(text) from public, anon, authenticated;
grant execute on function public.reset_calendar_token() to authenticated;
grant execute on function public.calendar_feed(text) to anon, authenticated;
