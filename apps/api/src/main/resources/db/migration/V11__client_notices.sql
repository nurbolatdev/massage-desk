-- Staff bookings and moves handled by the notice job. No personal data. When several events of one
-- appointment are handled together, only the latest one gets the outcome.

create table client_notices (
    event_id   uuid primary key references events (id) on delete cascade,
    claimed_at timestamptz not null,   -- API clock
    outcome    text check (outcome in ('sent', 'off', 'skipped', 'window_closed', 'failed'))  -- null until handled
);
