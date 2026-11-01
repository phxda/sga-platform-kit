-- Task 10.4: the filter and lookup columns found without an index in the 5x performance pass.
begin;
select plan(7);

select has_index('public', 'initiatives', 'initiatives_outcome', 'initiatives are indexed by outcome');
select has_index('public', 'communication_responses', 'communication_responses_responder', 'responses are indexed by responder contact');
select has_index('public', 'progress_updates', 'progress_updates_status', 'updates are indexed by status');
select has_index('public', 'positions', 'positions_committee', 'positions are indexed by committee');
select has_index('public', 'member_positions', 'member_positions_term', 'assignments are indexed by term');
select has_index('public', 'contacts', 'contacts_title_trgm', 'contact titles have a trigram index');
select has_index('public', 'contacts', 'contacts_email_trgm', 'contact emails have a trigram index');

select * from finish();
rollback;
