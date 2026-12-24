-- Only the API (table owner) reads and writes visit reminders; staff get no policy on purpose.

alter table visit_reminders enable row level security;
