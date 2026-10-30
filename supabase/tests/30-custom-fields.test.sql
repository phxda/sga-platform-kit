-- Task 3.1: custom fields and configurable lists engine (ARCHITECTURE.md 3.1, 6.4, 7).
-- Definitions: option checks and the delete guard. Values: the validation trigger
-- (SG004) for every type, normalising empties, unchanged values kept. RPCs:
-- set_custom_field_values, custom_fields_match / match_custom_fields,
-- reorder_config_list, set_config_list_default. And the point of it all: a definition
-- added by Leadership is usable on the next statement, with no deploy.
begin;
\ir fixtures/rls.psql
select plan(65);

-- Definitions ------------------------------------------------------------------------------

select throws_ok($$insert into public.custom_field_defs (entity, key, label, field_type)
  values ('initiative', 'empty_select', 'Empty', 'single_select')$$,
  '23514', null, 'a select field needs at least one option');
select throws_ok($$insert into public.custom_field_defs (entity, key, label, field_type, options)
  values ('initiative', 'bad_option', 'Bad', 'single_select', '[{"value": "Has Space", "label": "x"}]')$$,
  '23514', null, 'option values are slugs');
select throws_ok($$insert into public.custom_field_defs (entity, key, label, field_type, options)
  values ('initiative', 'dup_option', 'Dup', 'multi_select',
          '[{"value": "a", "label": "A"}, {"value": "a", "label": "Again"}]')$$,
  '23514', null, 'option values are unique');
select throws_ok($$insert into public.custom_field_defs (entity, key, label, field_type, options)
  values ('initiative', 'text_with_options', 'T', 'short_text', '[{"value": "a", "label": "A"}]')$$,
  '23514', null, 'only select types have options');
select throws_ok($$insert into public.custom_field_defs (entity, key, label, field_type, options)
  values ('initiative', 'no_label', 'L', 'single_select', '[{"value": "a"}]')$$,
  '23514', null, 'every option has a label');

-- Leadership adds one field of each type through the API (RLS: administer).
select lives_ok($$select tests.run_as('leadership', $q$
  insert into public.custom_field_defs (entity, key, label, field_type, options) values
    ('initiative', 'code', 'Budget code', 'short_text', '[]'),
    ('initiative', 'background', 'Background', 'long_text', '[]'),
    ('initiative', 'budget', 'Budget', 'number', '[]'),
    ('initiative', 'vote_on', 'Vote date', 'date', '[]'),
    ('initiative', 'season', 'Season', 'single_select',
       '[{"value": "fall", "label": "Fall"}, {"value": "spring", "label": "Spring"}]'),
    ('initiative', 'campuses', 'Campuses', 'multi_select',
       '[{"value": "homewood", "label": "Homewood"}, {"value": "peabody", "label": "Peabody"}, {"value": "east", "label": "East Baltimore"}]'),
    ('initiative', 'liaison', 'Liaison', 'member', '[]'),
    ('initiative', 'public', 'Publicly announced', 'checkbox', '[]'),
    ('initiative', 'proposal', 'Proposal link', 'url', '[]'),
    ('contact', 'pronouns', 'Pronouns', 'short_text', '[]')
$q$)$$, 'Leadership adds definitions of every type');
select ok(not tests.can_as('committee_lead', $$insert into public.custom_field_defs (entity, key, label, field_type)
  values ('initiative', 'sneaky', 'Sneaky', 'short_text')$$), 'a Committee Lead cannot add a field');
select is((select created_by from public.custom_field_defs where key = 'code'), tests.id('member:leadership'),
  'the creator is recorded from the session');

-- No deploy: the field just added takes values at once, from a Senator on their own initiative.
select lives_ok($$select tests.run_as('senator', format(
  'update public.initiatives set custom_fields = %L where id = %L',
  '{"code": "SGA-27", "budget": 1250.5, "vote_on": "2026-11-12", "season": "fall", "campuses": ["homewood", "east"], "public": true, "proposal": "https://example.edu/p"}',
  tests.id('ini_own:senator')))$$, 'a field added a moment ago accepts values with no deploy');
select is((select custom_fields from public.initiatives where id = tests.id('ini_own:senator')),
  '{"code": "SGA-27", "budget": 1250.5, "vote_on": "2026-11-12", "season": "fall", "campuses": ["homewood", "east"], "public": true, "proposal": "https://example.edu/p"}'::jsonb,
  'values are stored as given');
select is((select new_display from public.audit_log where row_id = tests.id('ini_own:senator')
  and field = 'custom_fields.season'), 'fall', 'custom field changes are in the changelog');

-- Value validation (SG004) -----------------------------------------------------------------

create function tests.set_cf(p_values text) returns void language sql as $$
  update public.initiatives set custom_fields = custom_fields || p_values::jsonb where id = tests.id('ini_other')
$$;

select throws_ok($$select tests.set_cf('{"nope": "x"}')$$, 'SG004', 'There is no custom field "nope" for this record.',
  'an unknown key is refused');
select throws_ok($$select tests.set_cf('{"pronouns": "they"}')$$, 'SG004', null,
  'a contact field cannot be set on an initiative');
select throws_ok($$select tests.set_cf(format('{"code": "%s"}', repeat('x', 501)))$$, 'SG004',
  'Budget code must be 500 characters or fewer.', 'short text is at most 500 characters');
select throws_ok($$select tests.set_cf('{"code": 12}')$$, 'SG004', 'Budget code must be text.', 'short text is a string');
select throws_ok($$select tests.set_cf('{"budget": "12"}')$$, 'SG004', 'Budget must be a number.', 'a number is a JSON number');
select throws_ok($$select tests.set_cf('{"budget": 1e15}')$$, 'SG004', 'Budget is too large.', 'numbers are bounded');
select throws_ok($$select tests.set_cf('{"vote_on": "2026-02-30"}')$$, 'SG004', 'Vote date must be a date.', 'a date must exist');
select throws_ok($$select tests.set_cf('{"vote_on": "11/12/2026"}')$$, 'SG004', 'Vote date must be a date.', 'dates are YYYY-MM-DD');
select throws_ok($$select tests.set_cf('{"season": "winter"}')$$, 'SG004', 'Choose one of the options for Season.',
  'a single select takes one of its options');
select throws_ok($$select tests.set_cf('{"campuses": ["homewood", "homewood"]}')$$, 'SG004', null,
  'a multi-select has no repeats');
select throws_ok($$select tests.set_cf('{"campuses": "homewood"}')$$, 'SG004', null, 'a multi-select is a list');
select throws_ok($$select tests.set_cf('{"campuses": ["mars"]}')$$, 'SG004', null, 'a multi-select takes its options only');
select throws_ok($$select tests.set_cf(format('{"liaison": "%s"}', gen_random_uuid()))$$, 'SG004',
  'Liaison must be an SGA member.', 'a member field holds an existing member');
select throws_ok($$select tests.set_cf('{"liaison": "not-a-uuid"}')$$, 'SG004', null, 'a member field holds a uuid');
select throws_ok($$select tests.set_cf('{"public": "yes"}')$$, 'SG004', null, 'a checkbox is a boolean');
select throws_ok($$select tests.set_cf('{"proposal": "javascript:alert(1)"}')$$, 'SG004',
  'Proposal link must be a web address starting with http:// or https://.', 'a url is http or https');
select lives_ok($$select tests.set_cf(format('{"liaison": "%s", "background": "Long story"}', tests.id('member:senator')))$$,
  'valid member and long text values are accepted');

-- The key that failed is in DETAIL, so forms can mark the field.
create function tests.detail_of(p_sql text) returns text language plpgsql as $$
declare v_detail text;
begin
  execute p_sql;
  return null;
exception when sqlstate 'SG004' then
  get stacked diagnostics v_detail = pg_exception_detail;
  return v_detail;
end $$;
select is(tests.detail_of($$select tests.set_cf('{"season": "winter"}')$$), 'season', 'the error names the field key');

-- Empty values are removed: null, blank text and empty lists all mean "not set".
select tests.set_cf('{"code": "  ", "campuses": [], "season": null}');
select ok(not ((select custom_fields from public.initiatives where id = tests.id('ini_other')) ?| array['code', 'campuses', 'season']),
  'blank text, empty lists and nulls are stripped');

-- A value set before its option was removed stays until someone changes it.
select tests.set_cf('{"season": "spring"}');
update public.custom_field_defs set options = '[{"value": "fall", "label": "Fall"}]' where key = 'season';
select lives_ok($$select tests.set_cf('{"budget": 5}')$$, 'an unchanged value whose option was removed is kept');
update public.initiatives set custom_fields = custom_fields - 'season' where id = tests.id('ini_other');
select throws_ok($$select tests.set_cf('{"season": "spring"}')$$, 'SG004', null, 'a removed option cannot be chosen');

-- Archived fields: values stay, but can't change.
update public.custom_field_defs set is_archived = true where key = 'background';
select lives_ok($$select tests.set_cf('{"budget": 6}')$$, 'an archived field''s stored value is kept on other edits');
select throws_ok($$select tests.set_cf('{"background": "New story"}')$$, 'SG004',
  'Background is archived, so its value can''t be changed.', 'an archived field cannot be changed');
update public.custom_field_defs set is_archived = false where key = 'background';

-- Delete guard ------------------------------------------------------------------------------

select throws_ok($$select tests.run_as('leadership', format('delete from public.custom_field_defs where key = %L', 'budget'))$$,
  '23503', null, 'a field with values cannot be deleted (archive it instead)');
select ok(tests.can_as('leadership', $$delete from public.custom_field_defs where key = 'pronouns'$$),
  'Leadership deletes a field no record uses');
select throws_ok($$update public.custom_field_defs set field_type = 'number' where key = 'code'$$,
  'SG007', null, 'a field''s type cannot change');

-- set_custom_field_values ------------------------------------------------------------------

select lives_ok($$select tests.run_as('senator', format('select public.set_custom_field_values(%L, %L, %L)',
  'initiative', tests.id('ini_own:senator'), '{"budget": 99, "code": null}'))$$,
  'a Senator sets values on their own initiative');
select is((select custom_fields from public.initiatives where id = tests.id('ini_own:senator')),
  '{"budget": 99, "vote_on": "2026-11-12", "season": "fall", "campuses": ["homewood", "east"], "public": true, "proposal": "https://example.edu/p"}'::jsonb,
  'set_custom_field_values merges: given keys change, null clears, others are kept');
select throws_ok($$select tests.run_as('senator', format('select public.set_custom_field_values(%L, %L, %L)',
  'initiative', tests.id('ini_other'), '{"budget": 1}'))$$,
  'P0002', null, 'a Senator cannot set values on an initiative they cannot edit');
select throws_ok($$select tests.run_as('senator', format('select public.set_custom_field_values(%L, %L, %L)',
  'initiative', tests.id('ini_own:senator'), '{"budget": "lots"}'))$$,
  'SG004', null, 'set_custom_field_values validates like any update');
select throws_ok($$select public.set_custom_field_values('initiative', gen_random_uuid(), '[]')$$,
  '22023', null, 'values must be an object');
select ok(not has_function_privilege('anon', 'public.set_custom_field_values(public.custom_field_entity, uuid, jsonb)', 'execute'),
  'anon cannot call set_custom_field_values');

-- Filters ----------------------------------------------------------------------------------

select ok(public.custom_fields_match('{"season": "fall"}', '{"season": {"op": "any", "values": ["fall", "spring"]}}'),
  'any: a single value in the list matches');
select ok(not public.custom_fields_match('{}', '{"season": {"op": "any", "values": ["fall"]}}'),
  'any: an unset value does not match');
select ok(public.custom_fields_match('{"campuses": ["east"]}', '{"campuses": {"op": "any", "values": ["homewood", "east"]}}'),
  'any: a multi-select matches when any option overlaps');
select ok(not public.custom_fields_match('{"campuses": ["peabody"]}', '{"campuses": {"op": "any", "values": ["east"]}}'),
  'any: no overlap, no match');
select ok(public.custom_fields_match('{"code": "SGA-27"}', '{"code": {"op": "contains", "text": "sga"}}'),
  'contains: case-insensitive substring');
select ok(public.custom_fields_match('{"code": "100%"}', '{"code": {"op": "contains", "text": "%"}}')
  and not public.custom_fields_match('{"code": "abc"}', '{"code": {"op": "contains", "text": "_"}}'),
  'contains: % and _ are literal');
select ok(public.custom_fields_match('{"budget": 50}', '{"budget": {"op": "range", "min": 10, "max": 50}}')
  and not public.custom_fields_match('{"budget": 9}', '{"budget": {"op": "range", "min": 10, "max": null}}'),
  'range: numbers compare as numbers, ends inclusive, either end optional');
select ok(public.custom_fields_match('{"budget": 100}', '{"budget": {"op": "range", "min": 9, "max": null}}'),
  'range: 100 is above 9 (not compared as text)');
select ok(public.custom_fields_match('{"vote_on": "2026-11-12"}', '{"vote_on": {"op": "range", "min": "2026-11-01", "max": "2026-11-30"}}'),
  'range: dates compare by day');
select ok(public.custom_fields_match('{}', '{"public": {"op": "is", "value": false}}')
  and not public.custom_fields_match('{}', '{"public": {"op": "is", "value": true}}'),
  'is: an unset checkbox counts as unchecked');
select ok(not public.custom_fields_match('{"season": "fall", "budget": 5}',
  '{"season": {"op": "any", "values": ["fall"]}, "budget": {"op": "range", "min": 10, "max": null}}'),
  'conditions on different fields are ANDed');
select ok(public.custom_fields_match('{"season": "fall"}', '{"season": {"op": "any", "values": []}}')
  and public.custom_fields_match('{}', '{}') and public.custom_fields_match('{}', null),
  'empty conditions constrain nothing');
select is(
  (select array_agg(m) from public.match_custom_fields('initiative', '{"season": {"op": "any", "values": ["fall"]}}') m),
  array[tests.id('ini_own:senator')], 'match_custom_fields returns the matching ids');
select is(tests.count_as('viewer', $$select count(*) from public.match_custom_fields('initiative', '{"budget": {"op": "range", "min": 0, "max": null}}')$$),
  2::bigint, 'match_custom_fields runs under the caller''s RLS (a Viewer reads all initiatives)');

-- Configurable lists ------------------------------------------------------------------------

select is(tests.count_as('leadership', format('select public.reorder_config_list(%L, array[%L, %L]::uuid[])',
  'outcomes', tests.id('outcome:useful'), tests.id('outcome:success'))), 1::bigint,
  'Leadership reorders a list in one statement (only rows whose position changed are written)');
select is((select array_agg(label order by sort_order) from public.outcomes),
  array['Useful outcome despite discontinuing', 'Successful'], 'the new order is stored');
select is(tests.count_as('senator', format('select public.reorder_config_list(%L, array[%L, %L]::uuid[])',
  'outcomes', tests.id('outcome:success'), tests.id('outcome:useful'))), 0::bigint,
  'a Senator''s reorder changes nothing (RLS)');
select throws_ok($$select public.reorder_config_list('members', array[]::uuid[])$$, '22023', null,
  'only whitelisted lists can be reordered');

select lives_ok($$select tests.run_as('leadership', format('select public.set_config_list_default(%L, %L)',
  'initiative_statuses', tests.id('status:active')))$$, 'Leadership changes the default status');
select is((select array_agg(id) from public.initiative_statuses where is_default), array[tests.id('status:active')],
  'exactly one default afterwards');
select throws_ok($$select tests.run_as('leadership', format('select public.set_config_list_default(%L, %L)',
  'initiative_statuses', tests.id('status:done')))$$, '23514', null, 'a closed status cannot be the default');
select throws_ok($$select tests.run_as('senator', format('select public.set_config_list_default(%L, %L)',
  'initiative_statuses', tests.id('status:proposed')))$$, 'P0002', null, 'a Senator cannot change the default');

select * from finish();
rollback;
