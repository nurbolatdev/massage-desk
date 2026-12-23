-- Only the API (table owner) reads and writes client notices; staff get no policy on purpose.

alter table client_notices enable row level security;
