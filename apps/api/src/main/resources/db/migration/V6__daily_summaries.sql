-- One row per local day the morning summary was handled; written only by the API; no personal data.

create table daily_summaries (
    day      date primary key,          -- local day in settings.time_zone
    sent_at  timestamptz not null       -- written by the API clock
);
