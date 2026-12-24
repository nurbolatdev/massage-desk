-- Only the API (table owner) reads and writes delivery statuses; staff get no policy on purpose.

alter table message_deliveries enable row level security;
