-- Phase 3 review fixes (3.R): the communications search treats % and _ literally, and
-- related_suggestions is no longer executable by public/anon (the grant to authenticated stays).

create or replace function public.filter_communications(
  p_filters jsonb default '{}'::jsonb,
  p_extra jsonb default '{}'::jsonb,
  p_custom jsonb default '{}'::jsonb
)
returns setof public.communications
language plpgsql stable
set search_path = ''
as $$
declare
  f private.filters := private.parse_filters(p_filters);
  v_status uuid[] := private.filter_ids(p_extra, 'status');
  v_channel uuid[] := private.filter_ids(p_extra, 'channel');
  -- % and _ in the search text match themselves, not any text or any character.
  v_q text := replace(replace(replace(nullif(btrim(coalesce(p_extra ->> 'q', '')), ''), '\', '\\'), '%', '\%'), '_', '\_');
begin
  return query
  select c.*
  from public.communications c
  where
    private.local_date(c.occurred_at) between f.period_from and f.period_to
    and (cardinality(v_status) = 0 or c.status_id = any (v_status))
    and (cardinality(v_channel) = 0 or c.channel_id = any (v_channel))
    and (v_q is null
      or c.ref ilike '%' || v_q || '%' escape '\'
      or c.subject ilike '%' || v_q || '%' escape '\'
      or c.summary ilike '%' || v_q || '%' escape '\')
    and (cardinality(f.committee) = 0
      or exists (
        select 1
        from public.record_links_both l
        join public.initiative_committees ic on ic.initiative_id = l.linked_id
        where l.record_type = 'communication' and l.record_id = c.id and l.linked_type = 'initiative'
          and ic.committee_id = any (f.committee))
      or exists (
        select 1 from public.member_affiliations ma
        where ma.member_id = c.responsible_member_id and ma.committee_id = any (f.committee)
          and ma.starts_at <= c.occurred_at and (ma.ends_at is null or ma.ends_at > c.occurred_at)))
    and (cardinality(f.member) = 0
      or c.responsible_member_id = any (f.member)
      or exists (
        select 1 from public.communication_participants cp
        where cp.communication_id = c.id and cp.member_id = any (f.member)))
    and (cardinality(f.department) = 0
      or c.department_id = any (f.department)
      or exists (
        select 1 from public.record_links_both l
        where l.record_type = 'communication' and l.record_id = c.id
          and l.linked_type = 'department' and l.linked_id = any (f.department)))
    and (cardinality(f.contact) = 0
      or c.contact_id = any (f.contact)
      or exists (
        select 1 from public.record_links_both l
        where l.record_type = 'communication' and l.record_id = c.id
          and l.linked_type = 'contact' and l.linked_id = any (f.contact)))
    and public.custom_fields_match(c.custom_fields, p_custom);
end
$$;


revoke execute on function public.related_suggestions(text, text, uuid, uuid) from public, anon;
