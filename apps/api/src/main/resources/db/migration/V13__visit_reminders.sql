-- Visit reminders taken by the reminder job, at most one per appointment, kind and visit time. The visit
-- time is part of the key, so an appointment moved to another time is reminded about the new one.
-- No personal data.

create table visit_reminders (
    appointment_id  uuid not null references appointments (id) on delete cascade,
    kind            text not null check (kind in ('day_before', 'same_day')),
    start_at        timestamptz not null,   -- the visit time the reminder is about
    claimed_at      timestamptz not null,   -- API clock
    outcome         text check (outcome in ('sent', 'no_conversation', 'failed')),  -- null until handled
    primary key (appointment_id, kind, start_at)
);
