package com.massagedesk.api.messaging;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Read model of the messages of one conversation, in the order of arrival at the server. */
@Repository
class MessageDirectory {

    record Row(UUID id, String author, @Nullable String text, Instant at, boolean deliveryFailed) {
    }

    /** Messages with their delivery status; only one of ours can be marked as not delivered. */
    private static final String SELECT_ROWS = """
            select m.id, m.author, m.body, m.created_at,
                   m.direction = 'out' and coalesce(d.status = 'failed', false) as delivery_failed
            from messages m
            left join message_deliveries d on d.wa_message_id = m.wa_message_id
            """;

    private final JdbcClient jdbc;

    MessageDirectory(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Newest first. With {@code before}, only messages that arrived earlier than that one; a message
     * of another conversation or an unknown id gives an empty page.
     */
    List<Row> page(UUID conversationId, @Nullable UUID before, int limit) {
        return jdbc.sql(SELECT_ROWS + """
                where m.conversation_id = :conversationId
                  and (cast(:before as uuid) is null
                       or m.seq < (select seq from messages
                                   where id = cast(:before as uuid) and conversation_id = :conversationId))
                order by m.seq desc
                limit :limit""")
                .param("conversationId", conversationId)
                .param("before", before)
                .param("limit", limit)
                .query((rs, rowNum) -> row(rs))
                .list();
    }

    Optional<Row> byId(UUID messageId) {
        return jdbc.sql(SELECT_ROWS + "where m.id = :id")
                .param("id", messageId)
                .query((rs, rowNum) -> row(rs))
                .optional();
    }

    private static Row row(ResultSet rs) throws SQLException {
        return new Row(
                rs.getObject("id", UUID.class),
                rs.getString("author"),
                rs.getString("body"),
                rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                rs.getBoolean("delivery_failed"));
    }
}
