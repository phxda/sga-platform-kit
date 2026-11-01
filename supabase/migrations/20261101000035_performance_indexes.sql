-- Task 10.4: indexes found missing by the 5x performance pass (see docs/performance.md).
--
-- At 5x demo data every list, search and dashboard call already answered in well under its
-- budget, because the tables are still a few pages each. These indexes cover the filter and
-- lookup columns that had none, so the same calls keep their plans as the data grows:
--   * initiatives.outcome_id: the shared Outcome filter and the outcome metrics;
--   * communication_responses.responder_contact_id: contact activity and contact removal checks;
--   * progress_updates.status_id: status-history reads and status removal checks;
--   * positions.committee_id: committee lead lookups behind permission checks;
--   * member_positions.term_id: term removal checks and the roster of one term;
--   * contacts title and email: the directory's partial-text search (ilike '%text%').
-- All are additive; no existing index or policy changes.

create index initiatives_outcome on public.initiatives (outcome_id)
  where outcome_id is not null;
create index communication_responses_responder on public.communication_responses (responder_contact_id)
  where responder_contact_id is not null;
create index progress_updates_status on public.progress_updates (status_id)
  where status_id is not null;
create index positions_committee on public.positions (committee_id)
  where committee_id is not null;
create index member_positions_term on public.member_positions (term_id)
  where term_id is not null;
create index contacts_title_trgm on public.contacts using gin (title extensions.gin_trgm_ops);
create index contacts_email_trgm on public.contacts using gin (email extensions.gin_trgm_ops);
