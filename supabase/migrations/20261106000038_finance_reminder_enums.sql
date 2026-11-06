-- Task 11.4: the notification and reminder values finance requests need. Added on their own
-- because a new enum value can't be used in the transaction that adds it;
-- 20261106000039_finance_platform.sql uses them.
alter type public.notification_event add value if not exists 'finance_request_overdue';
alter type public.notification_event add value if not exists 'finance_request_stalled';
alter type public.reminder_subject add value if not exists 'finance_request';
