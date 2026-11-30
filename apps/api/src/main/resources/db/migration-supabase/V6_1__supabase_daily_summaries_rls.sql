-- Only the API (table owner) reads and writes daily summaries; staff get no policy on purpose.

alter table daily_summaries enable row level security;
