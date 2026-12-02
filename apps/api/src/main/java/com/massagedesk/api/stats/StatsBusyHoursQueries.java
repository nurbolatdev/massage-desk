package com.massagedesk.api.stats;

import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Bookings that are not cancelled, by ISO weekday and local start hour in the master's time zone;
 * returns only non-empty cells, ordered by weekday and hour.
 */
@Repository
class StatsBusyHoursQueries {

    record HourCount(int weekday, int hour, long appointments) {
    }

    private static final String BUSY_HOURS_SQL = """
            select cast(extract(isodow from lower(a.period) at time zone cast(:zone as text)) as int) as weekday,
                   cast(extract(hour from lower(a.period) at time zone cast(:zone as text)) as int) as hour,
                   count(*) as appointments
            from appointments a
            where a.status <> 'cancelled'
              and lower(a.period) >= cast(:rangeStart as timestamptz)
              and lower(a.period) < cast(:rangeEnd as timestamptz)
            group by 1, 2
            order by 1, 2
            """;

    private final JdbcClient jdbc;

    StatsBusyHoursQueries(JdbcClient jdbc) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
    }

    List<HourCount> busyHours(StatsRange range, ZoneId zone) {
        Objects.requireNonNull(zone, "zone");
        return inRange(BUSY_HOURS_SQL, range)
                .param("zone", zone.getId())
                .query((rs, rowNum) -> new HourCount(
                        rs.getInt("weekday"),
                        rs.getInt("hour"),
                        rs.getLong("appointments")))
                .list();
    }

    private JdbcClient.StatementSpec inRange(String sql, StatsRange range) {
        Objects.requireNonNull(range, "range");
        return jdbc.sql(sql)
                .param("rangeStart", range.start().atOffset(ZoneOffset.UTC))
                .param("rangeEnd", range.end().atOffset(ZoneOffset.UTC));
    }
}
