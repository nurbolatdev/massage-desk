package com.massagedesk.api.messaging;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Read model of the conversations. Reads {@code clients} directly in SQL; the rule that tells whether
 * a conversation waits for the master lives only here. The last message is the last one in the order
 * of arrival at the server, which may differ from the order of the message times.
 */
@Repository
class ConversationDirectory {

    record LastMessage(String author, @Nullable String preview, Instant at) {
    }

    record Row(
            UUID id,
            UUID clientId,
            @Nullable String clientName,
            String clientPhone,
            boolean humanMode,
            boolean waiting,
            @Nullable Instant lastInboundAt,
            @Nullable LastMessage lastMessage) {
    }

    private static final String SELECT = """
            select v.id, v.client_id, c.name, c.phone, v.human_mode, v.last_inbound_at, v.last_message_at,
                   m.author, m.preview, m.created_at as message_at,
                   v.needs_attention
                       or ((v.human_mode or not cast(:botEnabled as boolean))
                           and coalesce(m.author = 'client', false)) as waiting
            from conversations v
            join clients c on c.id = v.client_id
            left join lateral (
                select author, left(body, 200) as preview, created_at
                from messages
                where conversation_id = v.id
                order by seq desc
                limit 1
            ) m on true
            """;

    private final JdbcClient jdbc;

    ConversationDirectory(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** A null filter is not applied; given both, a conversation has to match both. */
    List<Row> page(boolean botEnabled, @Nullable Boolean waiting, @Nullable Boolean humanMode, int limit,
            int offset) {
        return jdbc.sql("select * from (" + SELECT + """
                ) x
                where (cast(:waiting as boolean) is null or x.waiting = cast(:waiting as boolean))
                  and (cast(:humanMode as boolean) is null or x.human_mode = cast(:humanMode as boolean))
                order by x.waiting desc, x.last_message_at desc nulls last, x.id
                limit :limit offset :offset""")
                .param("botEnabled", botEnabled)
                .param("waiting", waiting, Types.BOOLEAN)
                .param("humanMode", humanMode, Types.BOOLEAN)
                .param("limit", limit)
                .param("offset", offset)
                .query((rs, rowNum) -> row(rs))
                .list();
    }

    Optional<Row> byId(UUID id, boolean botEnabled) {
        return jdbc.sql(SELECT + "where v.id = :id")
                .param("botEnabled", botEnabled)
                .param("id", id)
                .query((rs, rowNum) -> row(rs))
                .optional();
    }

    long waitingCount(boolean botEnabled) {
        return jdbc.sql("select count(*) from (" + SELECT + ") x where x.waiting")
                .param("botEnabled", botEnabled)
                .query(Long.class)
                .single();
    }

    private static Row row(ResultSet rs) throws SQLException {
        String author = rs.getString("author");
        LastMessage lastMessage = author == null
                ? null
                : new LastMessage(author, rs.getString("preview"), instant(rs, "message_at"));
        return new Row(
                rs.getObject("id", UUID.class),
                rs.getObject("client_id", UUID.class),
                rs.getString("name"),
                rs.getString("phone"),
                rs.getBoolean("human_mode"),
                rs.getBoolean("waiting"),
                instant(rs, "last_inbound_at"),
                lastMessage);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime odt = rs.getObject(column, OffsetDateTime.class);
        return odt == null ? null : odt.toInstant();
    }
}
