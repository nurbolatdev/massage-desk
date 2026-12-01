package com.massagedesk.api.stats;

import java.time.ZoneOffset;
import java.util.Objects;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Median first response time in seconds for client turns starting in a range. A turn start is an
 * inbound message whose previous message in the conversation (all history, ordered by
 * {@code (created_at, id)}) is not inbound or absent; its reply is the earliest outgoing message
 * (bot or master) strictly after the turn start, even past the range end. Unanswered turns are skipped.
 */
@Repository
class StatsResponseTimeQueries {

    private static final String MEDIAN_FIRST_RESPONSE_SQL = """
            select percentile_cont(0.5) within group (order by t.seconds) as median_seconds
            from (select extract(epoch from (select min(o.created_at) from messages o
                                             where o.conversation_id = i.conversation_id
                                               and o.direction = 'out'
                                               and o.created_at > i.created_at) - i.created_at) as seconds
                  from messages i
                  where i.direction = 'in'
                    and i.created_at >= cast(:rangeStart as timestamptz)
                    and i.created_at < cast(:rangeEnd as timestamptz)
                    and coalesce((select p.direction from messages p
                                  where p.conversation_id = i.conversation_id
                                    and (p.created_at, p.id) < (i.created_at, i.id)
                                  order by p.created_at desc, p.id desc
                                  limit 1), 'out') <> 'in') t
            where t.seconds is not null
            """;

    private final JdbcClient jdbc;

    StatsResponseTimeQueries(JdbcClient jdbc) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
    }

    Long medianFirstResponseSeconds(StatsRange range) {
        return inRange(MEDIAN_FIRST_RESPONSE_SQL, range)
                .query((rs, rowNum) -> Optional.ofNullable(rs.getObject("median_seconds", Double.class)))
                .single()
                .map(Math::round)
                .orElse(null);
    }

    private JdbcClient.StatementSpec inRange(String sql, StatsRange range) {
        Objects.requireNonNull(range, "range");
        return jdbc.sql(sql)
                .param("rangeStart", range.start().atOffset(ZoneOffset.UTC))
                .param("rangeEnd", range.end().atOffset(ZoneOffset.UTC));
    }
}
