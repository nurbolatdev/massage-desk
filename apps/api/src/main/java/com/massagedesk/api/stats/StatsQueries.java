package com.massagedesk.api.stats;

import com.massagedesk.api.booking.VisitRule;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Read model of the dashboard. Counts appointments and revenue directly in SQL (statuses are
 * matched as strings, visits follow {@link VisitRule}); an appointment belongs to a range when its
 * start is inside {@code [start, end)}.
 */
@Repository
class StatsQueries {

    record Totals(
            long appointments,
            long botAppointments,
            long manualAppointments,
            long noShows,
            long visits,
            BigDecimal revenue) {
    }

    record DayCount(LocalDate day, long bot, long manual) {
    }

    private static final String TOTALS_SQL = """
            select count(*) filter (where a.status <> 'cancelled') as appointments,
                   count(*) filter (where a.status <> 'cancelled' and a.source = 'bot') as bot_appointments,
                   count(*) filter (where a.status <> 'cancelled' and a.source = 'manual') as manual_appointments,
                   count(*) filter (where a.status = 'no_show') as no_shows,
                   count(*) filter (where %1$s) as visits,
                   coalesce(sum(s.price) filter (where %1$s), 0) as revenue
            from appointments a join services s on s.id = a.service_id
            where lower(a.period) >= cast(:rangeStart as timestamptz)
              and lower(a.period) < cast(:rangeEnd as timestamptz)
            """.formatted(VisitRule.SQL);

    private static final String DAILY_COUNTS_SQL = """
            select cast(lower(a.period) at time zone cast(:zone as text) as date) as day,
                   count(*) filter (where a.source = 'bot') as bot,
                   count(*) filter (where a.source = 'manual') as manual
            from appointments a
            where a.status <> 'cancelled'
              and lower(a.period) >= cast(:rangeStart as timestamptz)
              and lower(a.period) < cast(:rangeEnd as timestamptz)
            group by 1 order by 1
            """;

    private final JdbcClient jdbc;

    StatsQueries(JdbcClient jdbc) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
    }

    Totals totals(StatsRange range, Instant now) {
        Objects.requireNonNull(now, "now");
        return inRange(TOTALS_SQL, range)
                .param("now", now.atOffset(ZoneOffset.UTC))
                .query((rs, rowNum) -> new Totals(
                        rs.getLong("appointments"),
                        rs.getLong("bot_appointments"),
                        rs.getLong("manual_appointments"),
                        rs.getLong("no_shows"),
                        rs.getLong("visits"),
                        rs.getBigDecimal("revenue")))
                .single();
    }

    List<DayCount> dailyCounts(StatsRange range, ZoneId zone) {
        Objects.requireNonNull(zone, "zone");
        return inRange(DAILY_COUNTS_SQL, range)
                .param("zone", zone.getId())
                .query((rs, rowNum) -> new DayCount(
                        rs.getObject("day", LocalDate.class),
                        rs.getLong("bot"),
                        rs.getLong("manual")))
                .list();
    }

    private JdbcClient.StatementSpec inRange(String sql, StatsRange range) {
        Objects.requireNonNull(range, "range");
        return jdbc.sql(sql)
                .param("rangeStart", range.start().atOffset(ZoneOffset.UTC))
                .param("rangeEnd", range.end().atOffset(ZoneOffset.UTC));
    }
}
