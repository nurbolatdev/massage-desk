package com.massagedesk.api.stats;

import com.massagedesk.api.booking.VisitRule;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Objects;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Conversation funnel for a period {@code [start, end)} in SQL:
 * <ul>
 *   <li>{@code wrote}: conversations with at least one inbound message in the period;</li>
 *   <li>{@code booked}: of those, conversations whose client has a non-cancelled appointment created
 *       in {@code [first inbound message in the period, range end)} (any source);</li>
 *   <li>{@code came}: of those, conversations with at least one qualifying appointment that counts
 *       as a visit by {@link VisitRule};</li>
 *   <li>{@code handedToMaster}: conversations with a message authored by the master in the period,
 *       independent of {@code wrote}.</li>
 * </ul>
 * Bot offers of times are not recorded yet, so there is no such step here.
 */
@Repository
class StatsFunnelQueries {

    record Funnel(long wrote, long booked, long came, long handedToMaster) {
    }

    private static final String FUNNEL_SQL = """
            with wrote as (
                select m.conversation_id, v.client_id, min(m.created_at) as first_at
                from messages m join conversations v on v.id = m.conversation_id
                where m.direction = 'in'
                  and m.created_at >= cast(:rangeStart as timestamptz)
                  and m.created_at < cast(:rangeEnd as timestamptz)
                group by m.conversation_id, v.client_id
            ), booked as (
                select w.conversation_id, bool_or(%s) as came
                from wrote w join appointments a on a.client_id = w.client_id
                where a.status <> 'cancelled'
                  and a.created_at >= w.first_at
                  and a.created_at < cast(:rangeEnd as timestamptz)
                group by w.conversation_id
            )
            select (select count(*) from wrote) as wrote,
                   (select count(*) from booked) as booked,
                   (select count(*) from booked where came) as came,
                   (select count(distinct m.conversation_id) from messages m
                    where m.author = 'master'
                      and m.created_at >= cast(:rangeStart as timestamptz)
                      and m.created_at < cast(:rangeEnd as timestamptz)) as handed_to_master
            """.formatted(VisitRule.SQL);

    private final JdbcClient jdbc;

    StatsFunnelQueries(JdbcClient jdbc) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
    }

    Funnel funnel(StatsRange range, Instant now) {
        Objects.requireNonNull(now, "now");
        return inRange(FUNNEL_SQL, range)
                .param("now", now.atOffset(ZoneOffset.UTC))
                .query((rs, rowNum) -> new Funnel(
                        rs.getLong("wrote"),
                        rs.getLong("booked"),
                        rs.getLong("came"),
                        rs.getLong("handed_to_master")))
                .single();
    }

    private JdbcClient.StatementSpec inRange(String sql, StatsRange range) {
        Objects.requireNonNull(range, "range");
        return jdbc.sql(sql)
                .param("rangeStart", range.start().atOffset(ZoneOffset.UTC))
                .param("rangeEnd", range.end().atOffset(ZoneOffset.UTC));
    }
}
