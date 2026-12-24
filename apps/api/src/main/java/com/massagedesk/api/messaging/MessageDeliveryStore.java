package com.massagedesk.api.messaging;

import java.time.Instant;
import java.time.ZoneOffset;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Delivery statuses of messages, keyed by the WhatsApp message id. Statuses may arrive in any order
 * and more than once, so only a stronger one replaces the stored one: sent, failed, delivered, read.
 */
@Repository
class MessageDeliveryStore {

    private final JdbcClient jdbc;

    MessageDeliveryStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** One statement, so parallel deliveries cannot overwrite a stronger status with a weaker one. */
    void save(String waMessageId, String status, @Nullable Integer errorCode, Instant at) {
        jdbc.sql("""
                insert into message_deliveries (wa_message_id, status, error_code, updated_at)
                values (:waMessageId, :status, cast(:errorCode as int), cast(:at as timestamptz))
                on conflict (wa_message_id) do update
                set status = excluded.status,
                    error_code = excluded.error_code,
                    updated_at = excluded.updated_at
                where array_position(array['sent', 'failed', 'delivered', 'read'], excluded.status)
                    > array_position(array['sent', 'failed', 'delivered', 'read'], message_deliveries.status)""")
                .param("waMessageId", waMessageId)
                .param("status", status)
                .param("errorCode", errorCode)
                .param("at", at.atOffset(ZoneOffset.UTC))
                .update();
    }
}
