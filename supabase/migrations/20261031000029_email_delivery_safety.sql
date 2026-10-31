-- Task 6.R: email delivery safety.
--
-- 1. A member deactivated after a notification was queued is no longer emailed:
--    claim_pending_emails marks their pending rows 'skipped' instead of handing them out.
-- 2. No double send. The job calls mark_email_sent right after the provider accepts a message;
--    claim_pending_emails never hands out a row that carries the marker, and finishes such a row
--    itself ('sent', emailed_at = the marker) if the final record_email_result never landed.

alter table public.notifications add column email_sent_at timestamptz;

create function public.mark_email_sent(p_id uuid)
returns void
language sql security definer
set search_path = ''
as $$
  update public.notifications n
  set email_sent_at = coalesce(n.email_sent_at, now())
  where n.id = p_id and n.email_status = 'pending'
$$;

create or replace function public.claim_pending_emails(p_limit integer default 25)
returns table (
  id uuid, recipient_email text, recipient_name text, event public.notification_event,
  title text, body text, url text, created_at timestamptz
)
language sql security definer
set search_path = ''
as $$
  with finished as (
    update public.notifications n
    set email_status = 'sent', emailed_at = n.email_sent_at, email_error = null
    where n.email_status = 'pending' and n.email_sent_at is not null
    returning n.id
  ),
  dropped as (
    update public.notifications n
    set email_status = 'skipped'
    from public.members m
    where m.id = n.recipient_id and m.status <> 'active'
      and n.email_status = 'pending' and n.email_sent_at is null
    returning n.id
  ),
  picked as (
    select n.id from public.notifications n
    join public.members m on m.id = n.recipient_id and m.status = 'active'
    where n.email_status = 'pending' and n.email_sent_at is null
      and (n.email_claimed_at is null or n.email_claimed_at < now() - interval '10 minutes')
    order by n.created_at
    limit greatest(1, least(coalesce(p_limit, 25), 100))
    for update of n skip locked
  ),
  claimed as (
    update public.notifications n set email_claimed_at = now()
    from picked where n.id = picked.id
    returning n.id, n.recipient_id, n.event, n.title, n.body, n.url, n.created_at
  )
  select c.id, m.email, m.display_name, c.event, c.title, c.body, c.url, c.created_at
  from claimed c join public.members m on m.id = c.recipient_id
$$;

revoke execute on function public.mark_email_sent(uuid) from public, anon, authenticated;
grant execute on function public.mark_email_sent(uuid) to service_role;
