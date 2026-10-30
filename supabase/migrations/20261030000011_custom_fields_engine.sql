-- =====================================================================================
-- Task 3.1: custom fields and configurable lists engine (ARCHITECTURE.md 3.1, 3.3, 6.4, 7).
--   1. Option lists on select-type definitions are well formed.
--   2. Custom field values are validated against their definitions (SG004).
--   3. A definition with values on any record can't be deleted; archive it instead.
--   4. set_custom_field_values: merge values into one record in one statement.
--   5. custom_fields_match / match_custom_fields: the one definition of a custom field filter.
--   6. reorder_config_list / set_config_list_default: multi-row list writes in one transaction.
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- Shared: the table that holds an entity's custom field values.
-- -------------------------------------------------------------------------------------

create function private.custom_field_table(p_entity public.custom_field_entity)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select case p_entity
    when 'initiative' then 'initiatives'
    when 'communication' then 'communications'
    when 'contact' then 'contacts'
    when 'department' then 'departments'
  end
$$;


-- -------------------------------------------------------------------------------------
-- 1. Options: select types need 1-100 options [{value, label}], values are unique slugs
-- (they are stored on records and appear in URLs), labels 1-80 characters.
-- -------------------------------------------------------------------------------------

create function private.custom_field_options_valid(p_type public.custom_field_type, p_options jsonb)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  v_option jsonb;
  v_values text[] := '{}';
begin
  if p_options is null or jsonb_typeof(p_options) <> 'array' then
    return false;
  end if;
  if p_type not in ('single_select', 'multi_select') then
    return p_options = '[]'::jsonb;
  end if;
  if jsonb_array_length(p_options) not between 1 and 100 then
    return false;
  end if;
  for v_option in select o from jsonb_array_elements(p_options) o loop
    if jsonb_typeof(v_option) <> 'object'
       or coalesce(jsonb_typeof(v_option -> 'value'), '') <> 'string'
       or coalesce(jsonb_typeof(v_option -> 'label'), '') <> 'string'
       or (v_option ->> 'value') !~ '^[a-z0-9][a-z0-9_-]{0,59}$'
       or length(btrim(v_option ->> 'label')) not between 1 and 80
       or (v_option ->> 'value') = any (v_values) then
      return false;
    end if;
    v_values := v_values || (v_option ->> 'value');
  end loop;
  return true;
end
$$;

alter table public.custom_field_defs
  add constraint custom_field_defs_options_valid check (private.custom_field_options_valid(field_type, options));


-- -------------------------------------------------------------------------------------
-- 2. Values. Shapes (ARCHITECTURE.md 3.1): short/long text and url a string; number a
-- number; date "YYYY-MM-DD"; single select an option value; multi-select an array of
-- option values; member a member's uuid; checkbox a boolean. Limits match
-- src/lib/custom-fields/types.ts.
-- -------------------------------------------------------------------------------------

-- Null when the value fits the definition, else a sentence saying what is wrong.
create function private.custom_field_value_error(p_def public.custom_field_defs, p_value jsonb)
returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_type text := jsonb_typeof(p_value);
  v_text text;
  v_allowed text[];
  v_item jsonb;
  v_seen text[] := '{}';
begin
  if p_def.field_type in ('short_text', 'long_text', 'url', 'date', 'single_select', 'member') then
    if v_type <> 'string' then
      return format('%s must be text.', p_def.label);
    end if;
    v_text := p_value #>> '{}';
  end if;

  case p_def.field_type
    when 'short_text' then
      if length(v_text) > 500 then
        return format('%s must be 500 characters or fewer.', p_def.label);
      end if;
    when 'long_text' then
      if length(v_text) > 20000 then
        return format('%s must be 20,000 characters or fewer.', p_def.label);
      end if;
    when 'url' then
      if length(v_text) > 2000 or v_text !~* '^https?://[^[:space:]]+$' then
        return format('%s must be a web address starting with http:// or https://.', p_def.label);
      end if;
    when 'number' then
      if v_type <> 'number' then
        return format('%s must be a number.', p_def.label);
      end if;
      if abs(p_value::numeric) >= 1e15 then
        return format('%s is too large.', p_def.label);
      end if;
    when 'date' then
      if v_text !~ '^\d{4}-\d{2}-\d{2}$' or not pg_input_is_valid(v_text, 'date') then
        return format('%s must be a date.', p_def.label);
      end if;
    when 'single_select' then
      select array_agg(o ->> 'value') into v_allowed from jsonb_array_elements(p_def.options) o;
      if not (v_text = any (coalesce(v_allowed, '{}'))) then
        return format('Choose one of the options for %s.', p_def.label);
      end if;
    when 'multi_select' then
      if v_type <> 'array' then
        return format('%s must be a list of options.', p_def.label);
      end if;
      select array_agg(o ->> 'value') into v_allowed from jsonb_array_elements(p_def.options) o;
      for v_item in select e from jsonb_array_elements(p_value) e loop
        if jsonb_typeof(v_item) <> 'string'
           or not ((v_item #>> '{}') = any (coalesce(v_allowed, '{}')))
           or (v_item #>> '{}') = any (v_seen) then
          return format('Choose from the options for %s.', p_def.label);
        end if;
        v_seen := v_seen || (v_item #>> '{}');
      end loop;
    when 'member' then
      if not pg_input_is_valid(v_text, 'uuid') then
        return format('%s must be an SGA member.', p_def.label);
      end if;
      if not exists (select 1 from public.members m where m.id = v_text::uuid) then
        return format('%s must be an SGA member.', p_def.label);
      end if;
    when 'checkbox' then
      if v_type <> 'boolean' then
        return format('%s must be checked or unchecked.', p_def.label);
      end if;
  end case;
  return null;
end
$$;

-- Before insert or update of custom_fields. Empty values (null, blank text, empty lists)
-- are removed, so "cleared" and "never set" look the same. Only values that changed are
-- checked: a value set before its option was removed, or before its field was archived,
-- stays until someone changes it. Required is enforced by forms, not here (3.1).
create function private.validate_custom_fields()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_entity public.custom_field_entity := tg_argv[0]::public.custom_field_entity;
  v_old jsonb := '{}'::jsonb;
  v_key text;
  v_value jsonb;
  v_def public.custom_field_defs;
  v_error text;
begin
  if tg_op = 'UPDATE' then
    v_old := coalesce(old.custom_fields, '{}'::jsonb);
  end if;

  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into new.custom_fields
  from jsonb_each(coalesce(new.custom_fields, '{}'::jsonb)) e
  where not (
    e.value = 'null'::jsonb
    or e.value = '[]'::jsonb
    or (jsonb_typeof(e.value) = 'string' and btrim(e.value #>> '{}') = '')
  );

  for v_key, v_value in select e.key, e.value from jsonb_each(new.custom_fields) e loop
    continue when (v_old -> v_key) is not distinct from v_value;

    select d.* into v_def from public.custom_field_defs d where d.entity = v_entity and d.key = v_key;
    if not found then
      raise exception 'There is no custom field "%" for this record.', v_key
        using errcode = 'SG004', detail = v_key;
    end if;
    if v_def.is_archived then
      raise exception '% is archived, so its value can''t be changed.', v_def.label
        using errcode = 'SG004', detail = v_key;
    end if;
    v_error := private.custom_field_value_error(v_def, v_value);
    if v_error is not null then
      raise exception '%', v_error using errcode = 'SG004', detail = v_key;
    end if;
  end loop;

  return new;
end
$$;

create trigger initiatives_custom_fields before insert or update of custom_fields on public.initiatives
  for each row execute function private.validate_custom_fields('initiative');
create trigger communications_custom_fields before insert or update of custom_fields on public.communications
  for each row execute function private.validate_custom_fields('communication');
create trigger contacts_custom_fields before insert or update of custom_fields on public.contacts
  for each row execute function private.validate_custom_fields('contact');
create trigger departments_custom_fields before insert or update of custom_fields on public.departments
  for each row execute function private.validate_custom_fields('department');


-- -------------------------------------------------------------------------------------
-- 3. Deleting a definition: only while no record has a value for it (8.1 offers archive).
-- -------------------------------------------------------------------------------------

create function private.guard_custom_field_delete()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count bigint;
begin
  execute format('select count(*) from public.%I where custom_fields ? $1', private.custom_field_table(old.entity))
    using old.key into v_count;
  if v_count > 0 then
    raise exception '% has a value on % record%. Archive it instead.', old.label, v_count,
      case when v_count = 1 then '' else 's' end
      using errcode = '23503', hint = 'show';
  end if;
  return old;
end
$$;

create trigger custom_field_defs_guard_delete before delete on public.custom_field_defs
  for each row execute function private.guard_custom_field_delete();


-- -------------------------------------------------------------------------------------
-- 4. Set some custom field values on one record; keys not in p_values are kept, a null
-- clears. Security invoker: RLS decides who may edit the record. Returns the new values.
-- -------------------------------------------------------------------------------------

create function public.set_custom_field_values(
  p_entity public.custom_field_entity,
  p_record_id uuid,
  p_values jsonb
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_values is null or jsonb_typeof(p_values) <> 'object' then
    raise exception 'Custom field values must be an object' using errcode = '22023';
  end if;
  execute format(
    'update public.%I set custom_fields = custom_fields || $1 where id = $2 returning custom_fields',
    private.custom_field_table(p_entity)
  ) using p_values, p_record_id into v_result;
  if v_result is null then
    raise exception 'That record wasn''t found, or you can''t edit it.'
      using errcode = 'P0002', hint = 'show';
  end if;
  return v_result;
end
$$;


-- -------------------------------------------------------------------------------------
-- 5. Custom field filters (ARCHITECTURE.md 7). p_filter maps a field key to one of:
--   {"op": "any", "values": [..]}           single select, multi-select, member: any of
--   {"op": "contains", "text": ".."}        text and url: case-insensitive substring
--   {"op": "range", "min": .., "max": ..}   number (numbers) or date ("YYYY-MM-DD"); either end optional
--   {"op": "is", "value": true|false}       checkbox; unset counts as false
-- Conditions on different keys are ANDed. Lists, metrics and the report builder all use
-- this function, so a custom field filter means the same thing everywhere.
-- -------------------------------------------------------------------------------------

create function public.custom_fields_match(p_values jsonb, p_filter jsonb)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  v_key text;
  v_cond jsonb;
  v_value jsonb;
  v_text text;
begin
  if p_filter is null or jsonb_typeof(p_filter) <> 'object' then
    return true;
  end if;
  for v_key, v_cond in select e.key, e.value from jsonb_each(p_filter) e loop
    v_value := coalesce(p_values, '{}'::jsonb) -> v_key;
    case v_cond ->> 'op'
      when 'any' then
        if coalesce(jsonb_typeof(v_cond -> 'values'), '') <> 'array' or jsonb_array_length(v_cond -> 'values') = 0 then
          continue;
        end if;
        if v_value is null then
          return false;
        end if;
        if jsonb_typeof(v_value) = 'array' then
          if not exists (
            select 1 from jsonb_array_elements_text(v_value) have
            join jsonb_array_elements_text(v_cond -> 'values') want on have = want
          ) then
            return false;
          end if;
        elsif not exists (
          select 1 from jsonb_array_elements_text(v_cond -> 'values') want where want = v_value #>> '{}'
        ) then
          return false;
        end if;
      when 'contains' then
        v_text := btrim(coalesce(v_cond ->> 'text', ''));
        continue when v_text = '';
        if v_value is null or jsonb_typeof(v_value) <> 'string'
           or strpos(lower(v_value #>> '{}'), lower(v_text)) = 0 then
          return false;
        end if;
      when 'range' then
        continue when coalesce(v_cond -> 'min', 'null'::jsonb) = 'null'::jsonb
                  and coalesce(v_cond -> 'max', 'null'::jsonb) = 'null'::jsonb;
        if v_value is null then
          return false;
        end if;
        if jsonb_typeof(v_value) = 'number' then
          if (jsonb_typeof(v_cond -> 'min') = 'number' and v_value::numeric < (v_cond ->> 'min')::numeric)
             or (jsonb_typeof(v_cond -> 'max') = 'number' and v_value::numeric > (v_cond ->> 'max')::numeric) then
            return false;
          end if;
        elsif jsonb_typeof(v_value) = 'string' then
          if (jsonb_typeof(v_cond -> 'min') = 'string' and (v_value #>> '{}') < (v_cond ->> 'min'))
             or (jsonb_typeof(v_cond -> 'max') = 'string' and (v_value #>> '{}') > (v_cond ->> 'max')) then
            return false;
          end if;
        else
          return false;
        end if;
      when 'is' then
        continue when coalesce(jsonb_typeof(v_cond -> 'value'), '') <> 'boolean';
        if (coalesce(v_value, 'false'::jsonb) = 'true'::jsonb) <> (v_cond -> 'value')::boolean then
          return false;
        end if;
      else
        continue;
    end case;
  end loop;
  return true;
end
$$;

-- IDs of the entity's records the caller can read that match p_filter. Security invoker.
create function public.match_custom_fields(p_entity public.custom_field_entity, p_filter jsonb)
returns setof uuid
language plpgsql stable
set search_path = ''
as $$
begin
  return query execute format(
    'select id from public.%I where public.custom_fields_match(custom_fields, $1)',
    private.custom_field_table(p_entity)
  ) using p_filter;
end
$$;


-- -------------------------------------------------------------------------------------
-- 6. Configurable lists. One function per multi-row write, security invoker so the
-- administer policies apply; table names come from a fixed whitelist.
-- -------------------------------------------------------------------------------------

create function private.config_list_table(p_list text)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select case
    when p_list in ('initiative_statuses', 'outcomes', 'categories', 'communication_channels',
                    'communication_statuses', 'custom_field_defs') then p_list
  end
$$;

-- Sets sort_order to each id's position in p_ids (0, 1, 2, ...). Ids not in the list keep
-- their order; returns how many rows moved.
create function public.reorder_config_list(p_list text, p_ids uuid[])
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_table text := private.config_list_table(p_list);
  v_count integer;
begin
  if v_table is null then
    raise exception 'Unknown list "%"', p_list using errcode = '22023';
  end if;
  execute format(
    'update public.%I t set sort_order = o.ord - 1
       from unnest($1::uuid[]) with ordinality as o(id, ord)
      where t.id = o.id and t.sort_order is distinct from o.ord - 1',
    v_table
  ) using p_ids;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;

-- Makes p_id the list's default (statuses, channels, communication statuses).
create function public.set_config_list_default(p_list text, p_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_table text := private.config_list_table(p_list);
  v_count integer;
begin
  if v_table is null or p_list not in ('initiative_statuses', 'communication_channels', 'communication_statuses') then
    raise exception 'The list "%" has no default', p_list using errcode = '22023';
  end if;
  execute format('update public.%I set is_default = false where is_default and id <> $1', v_table) using p_id;
  execute format('update public.%I set is_default = true where id = $1 and not is_archived', v_table) using p_id;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'That entry wasn''t found, is archived, or you can''t change it.'
      using errcode = 'P0002', hint = 'show';
  end if;
end
$$;


-- -------------------------------------------------------------------------------------
-- Grants: the session's role runs these (RLS applies); anon never does.
-- -------------------------------------------------------------------------------------

-- Deleting an unused definition (policy custom_field_defs_delete_admin; guard above).
grant delete on public.custom_field_defs to authenticated;

revoke execute on function
  public.set_custom_field_values(public.custom_field_entity, uuid, jsonb),
  public.custom_fields_match(jsonb, jsonb),
  public.match_custom_fields(public.custom_field_entity, jsonb),
  public.reorder_config_list(text, uuid[]),
  public.set_config_list_default(text, uuid)
from public, anon;
grant execute on function
  public.set_custom_field_values(public.custom_field_entity, uuid, jsonb),
  public.custom_fields_match(jsonb, jsonb),
  public.match_custom_fields(public.custom_field_entity, jsonb),
  public.reorder_config_list(text, uuid[]),
  public.set_config_list_default(text, uuid)
to authenticated, service_role;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
