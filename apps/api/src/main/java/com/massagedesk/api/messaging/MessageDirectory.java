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

    record Row(UUID id, String author, @Nullable String text, Instant at) {
    }

    private final JdbcClient jdbc;

    MessageDirectory(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Newest first. With {@code before}, only messages that arrived earlier than that one; a message
     * of another conversation or an unknown id gives an empty page.
     */
    List<Row> page(UUID conversationId, @Nullable UUID before, int limit) {
        return jdbc.sql("""
                select id, author, body, created_at
                from messages
                where conversation_id = :conversationId
                  and (cast(:before as uuid) is null
                       or seq < (select seq from messages
                                 where id = cast(:before as uuid) and conversation_id = :conversationId))
                order by seq desc
                limit :limit""")
                .param("conversationId", conversationId)
                .param("before", before)
                .param("limit", limit)
                .query((rs, rowNum) -> row(rs))
                .list();
    }

    Optional<Row> byId(UUID messageId) {
        return jdbc.sql("select id, author, body, created_at from messages where id = :id")
                .param("id", messageId)
                .query((rs, rowNum) -> row(rs))
                .optional();
    }

    private static Row row(ResultSet rs) throws SQLException {
        return new Row(
                rs.getObject("id", UUID.class),
                rs.getString("author"),
                rs.getString("body"),
                rs.getObject("created_at", OffsetDateTime.class).toInstant());
    }
}
