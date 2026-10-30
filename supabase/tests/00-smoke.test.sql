-- Smoke test for the pgTAP harness. Real RLS tests arrive with the migrations (task 1.3).
begin;
select plan(1);

select ok(true, 'pgTAP runs against the local database');

select * from finish();
rollback;
