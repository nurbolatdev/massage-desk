package com.massagedesk.api.messaging;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Read model of the webhook log. The stored {@code payload} holds client data (phones, names,
 * texts) and never leaves this class: only the kind of a delivery and a short type code do.
 */
@Repository
class WebhookLogDirectory {

    /** A type code of the platform; anything else in its place could carry client data. */
    private static final Pattern DETAIL = Pattern.compile("[a-z_]{1,32}");

    record Row(UUID id, String kind, @Nullable String detail, boolean signatureValid, String status,
            @Nullable String error, Instant receivedAt, @Nullable Long durationMs) {
    }

    private final JdbcClient jdbc;

    WebhookLogDirectory(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Newest first. With {@code before}, only deliveries older than that one; an unknown id gives an
     * empty page. The page is picked first, so that only its payloads are parsed.
     */
    List<Row> page(@Nullable String status, @Nullable UUID before, int limit) {
        return jdbc.sql("""
                select d.id, d.signature_valid, d.status, d.error, d.created_at, d.processed_at,
                       d.payload is not null as has_payload,
                       jsonb_path_query_first(d.payload,
                               '$.entry[*].changes[*].value.messages[*].type') #>> '{}' as message_type,
                       jsonb_path_query_first(d.payload,
                               '$.entry[*].changes[*].value.statuses[*].status') #>> '{}' as delivery_status
                from (select * from webhook_logs
                      where (cast(:status as text) is null or status = cast(:status as text))
                        and (cast(:before as uuid) is null
                             or (created_at, id) < (select created_at, id from webhook_logs
                                                    where id = cast(:before as uuid)))
                      order by created_at desc, id desc
                      limit :limit) d
                order by d.created_at desc, d.id desc""")
                .param("status", status)
                .param("before", before)
                .param("limit", limit)
                .query((rs, rowNum) -> row(rs))
                .list();
    }

    private static Row row(ResultSet rs) throws SQLException {
        String messageType = rs.getString("message_type");
        String deliveryStatus = rs.getString("delivery_status");
        String kind;
        String detail = null;
        if (messageType != null) {
            kind = "message";
            detail = safeDetail(messageType);
        } else if (deliveryStatus != null) {
            kind = "status";
            detail = safeDetail(deliveryStatus);
        } else {
            kind = rs.getBoolean("has_payload") ? "other" : "unknown";
        }
        Instant receivedAt = rs.getObject("created_at", OffsetDateTime.class).toInstant();
        return new Row(
                rs.getObject("id", UUID.class),
                kind,
                detail,
                rs.getBoolean("signature_valid"),
                rs.getString("status"),
                rs.getString("error"),
                receivedAt,
                durationMs(receivedAt, rs.getObject("processed_at", OffsetDateTime.class)));
    }

    private static @Nullable String safeDetail(String value) {
        return DETAIL.matcher(value).matches() ? value : null;
    }

    /** Approximate: the start is the database clock, the end is the application clock. */
    private static @Nullable Long durationMs(Instant receivedAt, @Nullable OffsetDateTime processedAt) {
        if (processedAt == null) {
            return null;
        }
        return Math.max(0, Duration.between(receivedAt, processedAt.toInstant()).toMillis());
    }
}
