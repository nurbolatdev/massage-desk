-- Statistics indexes and the appointment period check (portable PostgreSQL, also applied on Supabase).

-- statistics filter appointments by the start of the period, and repeat clients look up one client's earlier starts
create index appointments_period_start_idx on appointments (lower(period));
create index appointments_client_start_idx on appointments (client_id, lower(period));

-- every appointment is a finite half-open range [start, end), like time off.
-- "not valid": rows that already exist are not checked, so the migration cannot fail on old data;
-- every new or updated row is checked.
alter table appointments
    add constraint appointments_period_bounded check (
        not isempty(period)
        and not lower_inf(period)
        and not upper_inf(period)
        and lower_inc(period)
        and not upper_inc(period)) not valid;
