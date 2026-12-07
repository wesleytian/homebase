-- Tag each quarterly goal with the quarter it belongs to (e.g. '2026-Q1') so
-- the dashboard can show only the current quarter's goals and keep older ones
-- under "Past quarters". Existing rows are backfilled from created_at.
alter table public.quarterly_goals add column if not exists quarter text;

update public.quarterly_goals
set quarter = to_char(to_timestamp(created_at / 1000.0), 'YYYY') || '-Q' || to_char(to_timestamp(created_at / 1000.0), 'Q')
where quarter is null;
