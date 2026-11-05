-- Task 11.1: finance requests are linkable records (documents and record links attach to
-- them like any other record). A new enum value can't be used in the transaction that adds
-- it, so it gets its own migration; 20261105000037_finance.sql builds on it.
alter type public.record_type add value if not exists 'finance_request';
