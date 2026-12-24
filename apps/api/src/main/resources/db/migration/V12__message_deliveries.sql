-- Delivery status of an outbound message as reported by WhatsApp.
-- No foreign key to messages: a status can arrive before we have recorded the message, and it waits
-- here for it. One row per message keeps the strongest status: sent < failed < delivered < read.

create table message_deliveries (
    wa_message_id  text primary key,
    status         text not null check (status in ('sent', 'failed', 'delivered', 'read')),
    error_code     int,                    -- Meta error code, only for failed
    updated_at     timestamptz not null,   -- API clock
    check (error_code is null or status = 'failed')
);
