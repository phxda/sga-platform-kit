-- =====================================================================================
-- Task 5.1: notifications (ARCHITECTURE.md section 9).
--
-- Notifications are created only inside the database, by private.notify(), so every route
-- (forms, kanban, quick update, API) notifies the same way. Triggers cover the immediate
-- events; run_reminders (5.2) calls private.notify for the scheduled ones.
--
-- Rules every event follows:
--   * One notification per (recipient, event, dedupe key). The key names the thing that
--     happened (an owner row, a task and its owner, a request, a status change), so repeated
--     edits and retries never create a second one.
--   * The actor never hears about their own action, and a change with no member behind it
--     (a seed, an import, a maintenance script) notifies nobody.
--   * email_status is 'pending' when an email should go (the member's preference, default on;
--     always for the D6 events), else 'skipped'. The app's job route delivers pending rows
--     through claim_pending_emails / record_email_result (service role only).
-- =====================================================================================

alter table public.notifications
  add column dedupe_key text,
  add column email_claimed_at timestamptz;

create unique index notifications_dedupe on public.notifications (recipient_id, event, dedupe_key)
  where dedupe_key is not null;


-- -------------------------------------------------------------------------------------
-- 1. The one way to create a notification
-- -------------------------------------------------------------------------------------

-- Returns the new notification's id, or null when nothing was created (the recipient is the
-- actor, is not an active member, or already has this notification).
create function private.notify(
  p_recipient uuid,
  p_event public.notification_event,
  p_title text,
  p_body text,
  p_url text,
  p_subject_type text default null,
  p_subject_id uuid default null,
  p_actor uuid default null,
  p_dedupe text default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email boolean;
  v_id uuid;
begin
  if p_recipient is null or p_recipient is not distinct from p_actor then
    return null;
  end if;
  if not exists (select 1 from public.members m where m.id = p_recipient and m.status = 'active') then
    return null;
  end if;

  -- D6: overdue reminders and escalations always email. The rest follow the preference.
  if p_event in ('task_overdue', 'initiative_update_overdue', 'escalated') then
    v_email := true;
  else
    select coalesce(
      (select np.email_enabled from public.notification_preferences np
        where np.member_id = p_recipient and np.event = p_event),
      true) into v_email;
  end if;

  insert into public.notifications (recipient_id, event, title, body, url, subject_type, subject_id,
                                    actor_id, email_status, dedupe_key)
  values (p_recipient, p_event, p_title, p_body, p_url, p_subject_type, p_subject_id, p_actor,
          case when v_email then 'pending'::public.email_status else 'skipped'::public.email_status end,
          p_dedupe)
  on conflict (recipient_id, event, dedupe_key) where dedupe_key is not null do nothing
  returning id into v_id;
  return v_id;
end
$$;


-- -------------------------------------------------------------------------------------
-- 2. Who to tell
-- -------------------------------------------------------------------------------------

-- Current holders of a committee-lead position (chair, vice chair) for the committee.
create function private.committee_leaders(p_committee uuid)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select distinct mp.member_id
  from public.member_positions mp
  join public.positions p on p.id = mp.position_id
  join public.members m on m.id = mp.member_id
  where mp.ended_at is null
    and p.tier = 'committee_lead'
    and coalesce(mp.committee_id, p.committee_id) = p_committee
    and m.status = 'active'
$$;

-- Member leads of an initiative plus the leaders of its lead committees.
create function private.initiative_leads(p_initiative uuid)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select o.member_id from public.initiative_owners o
  where o.initiative_id = p_initiative and o.role = 'lead' and o.member_id is not null
  union
  select private.committee_leaders(o.committee_id) from public.initiative_owners o
  where o.initiative_id = p_initiative and o.role = 'lead' and o.committee_id is not null
$$;

create function private.initiative_url(p_initiative uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select '/initiatives/' || i.ref from public.initiatives i where i.id = p_initiative
$$;

create function private.display_name_of(p_member uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select m.display_name from public.members m where m.id = p_member
$$;


-- -------------------------------------------------------------------------------------
-- 3. Triggers for the immediate events
-- -------------------------------------------------------------------------------------

-- initiative_assigned: an owner is added. A committee owner notifies its leaders.
create function private.notify_initiative_owner()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.current_member_id();
  v_ini public.initiatives;
  v_recipient uuid;
begin
  if v_actor is null then
    return null;
  end if;
  select * into v_ini from public.initiatives i where i.id = new.initiative_id;
  for v_recipient in
    select new.member_id where new.member_id is not null
    union
    select private.committee_leaders(new.committee_id) where new.committee_id is not null
  loop
    perform private.notify(
      v_recipient, 'initiative_assigned',
      case when new.member_id is not null
        then 'You were added to ' || v_ini.ref || ' as ' || new.role::text
        else (select c.name from public.committees c where c.id = new.committee_id)
             || ' was added to ' || v_ini.ref || ' as ' || new.role::text
      end,
      v_ini.title,
      '/initiatives/' || v_ini.ref, 'initiative', v_ini.id, v_actor, 'owner:' || new.id::text);
  end loop;
  return null;
end
$$;
create trigger initiative_owners_notify after insert on public.initiative_owners
  for each row execute function private.notify_initiative_owner();

-- task_assigned: a task is created, or its owner changes.
create function private.notify_task_owner()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.current_member_id();
  v_url text;
begin
  if v_actor is null then
    return null;
  end if;
  v_url := coalesce(
    private.initiative_url(new.initiative_id),
    (select '/communications/' || c.ref from public.communications c where c.id = new.communication_id),
    '/my-work');
  perform private.notify(
    new.owner_id, 'task_assigned',
    'New task ' || new.ref || ': ' || new.title,
    'Due ' || to_char(new.due_date, 'FMMon FMDD, YYYY'),
    v_url, 'task', new.id, v_actor, 'task:' || new.id::text || ':' || new.owner_id::text);
  return null;
end
$$;
create trigger tasks_notify_insert after insert on public.tasks
  for each row execute function private.notify_task_owner();
create trigger tasks_notify_owner after update of owner_id on public.tasks
  for each row when (old.owner_id is distinct from new.owner_id)
  execute function private.notify_task_owner();

-- update_requested: someone asks the leads of an initiative for an update.
create function private.notify_update_request()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(new.requested_by, private.current_member_id());
  v_ini public.initiatives;
  v_recipient uuid;
begin
  if v_actor is null then
    return null;
  end if;
  select * into v_ini from public.initiatives i where i.id = new.initiative_id;
  for v_recipient in select private.initiative_leads(new.initiative_id) loop
    perform private.notify(
      v_recipient, 'update_requested',
      private.display_name_of(v_actor) || ' asked for an update on ' || v_ini.ref,
      coalesce(nullif(btrim(new.message), ''), v_ini.title),
      '/initiatives/' || v_ini.ref, 'update_request', new.id, v_actor, 'request:' || new.id::text);
  end loop;
  return null;
end
$$;
create trigger update_requests_notify after insert on public.update_requests
  for each row execute function private.notify_update_request();

-- initiative_status_changed: member leads and supporters hear about a new status.
create function private.notify_initiative_status()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.current_member_id();
  v_label text;
  v_recipient uuid;
begin
  if v_actor is null then
    return null;
  end if;
  select s.label into v_label from public.initiative_statuses s where s.id = new.status_id;
  for v_recipient in
    select o.member_id from public.initiative_owners o
    where o.initiative_id = new.id and o.member_id is not null
  loop
    perform private.notify(
      v_recipient, 'initiative_status_changed',
      new.ref || ' is now ' || v_label,
      new.title,
      '/initiatives/' || new.ref, 'initiative', new.id, v_actor,
      'status:' || new.id::text || ':' || new.status_id::text || ':'
        || (extract(epoch from new.status_changed_at) * 1000000)::bigint::text);
  end loop;
  return null;
end
$$;
create trigger initiatives_notify_status after update of status_id on public.initiatives
  for each row when (old.status_id is distinct from new.status_id)
  execute function private.notify_initiative_status();


-- -------------------------------------------------------------------------------------
-- 4. Email delivery (service role only; called by the app's /api/jobs/email route)
-- -------------------------------------------------------------------------------------

-- Hands out a batch of pending emails exactly once: a claimed row is skipped by other
-- callers for ten minutes, after which an unfinished claim (a crashed job) is offered again.
create function public.claim_pending_emails(p_limit integer default 25)
returns table (
  id uuid, recipient_email text, recipient_name text, event public.notification_event,
  title text, body text, url text, created_at timestamptz
)
language sql security definer
set search_path = ''
as $$
  with picked as (
    select n.id from public.notifications n
    where n.email_status = 'pending'
      and (n.email_claimed_at is null or n.email_claimed_at < now() - interval '10 minutes')
    order by n.created_at
    limit greatest(1, least(coalesce(p_limit, 25), 100))
    for update skip locked
  ),
  claimed as (
    update public.notifications n set email_claimed_at = now()
    from picked where n.id = picked.id
    returning n.id, n.recipient_id, n.event, n.title, n.body, n.url, n.created_at
  )
  select c.id, m.email, m.display_name, c.event, c.title, c.body, c.url, c.created_at
  from claimed c join public.members m on m.id = c.recipient_id
$$;

create function public.record_email_result(p_id uuid, p_sent boolean, p_error text default null)
returns void
language sql security definer
set search_path = ''
as $$
  update public.notifications n
  set email_status = case when p_sent then 'sent'::public.email_status else 'failed'::public.email_status end,
      emailed_at = case when p_sent then now() end,
      email_error = case when p_sent then null else left(p_error, 500) end
  where n.id = p_id and n.email_status = 'pending'
$$;

revoke execute on function
  private.notify(uuid, public.notification_event, text, text, text, text, uuid, uuid, text),
  private.committee_leaders(uuid),
  private.initiative_leads(uuid),
  private.initiative_url(uuid),
  private.display_name_of(uuid),
  private.notify_initiative_owner(),
  private.notify_task_owner(),
  private.notify_update_request(),
  private.notify_initiative_status(),
  public.claim_pending_emails(integer),
  public.record_email_result(uuid, boolean, text)
from public, anon, authenticated;

grant execute on function
  public.claim_pending_emails(integer),
  public.record_email_result(uuid, boolean, text)
to service_role;
