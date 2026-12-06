-- A new installation starts with three services so the bot has something to offer.
-- Inserted only when the services table is empty; prices are placeholders
-- that the master edits afterwards.
insert into services (id, name, duration_min, price, sort_order)
select v.id, v.name, v.duration_min, v.price, v.sort_order
from (values
    ('00000000-0000-4000-8000-000000000001'::uuid, 'Классический массаж', 60, 8000.00, 1),
    ('00000000-0000-4000-8000-000000000002'::uuid, 'Массаж спины', 30, 5000.00, 2),
    ('00000000-0000-4000-8000-000000000003'::uuid, 'Массаж всего тела', 90, 12000.00, 3)
) as v (id, name, duration_min, price, sort_order)
where not exists (select 1 from services)
on conflict (id) do nothing;
