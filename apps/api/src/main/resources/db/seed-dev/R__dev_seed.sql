-- Development seed (profile "seed"): placeholder working hours so the schedule has
-- something to show. Services come from migration V8 when the catalogue is empty.
-- Repeatable and idempotent: runs after all versioned migrations, never duplicates rows.

-- Monday to Saturday, 10:00-14:00 and 15:00-19:00 (a break between the blocks).
insert into working_hours (weekday, start_time, end_time)
select d, b.start_time, b.end_time
from generate_series(1, 6) as d,
     (values ('10:00'::time, '14:00'::time), ('15:00'::time, '19:00'::time)) as b (start_time, end_time)
where not exists (select 1 from working_hours);
