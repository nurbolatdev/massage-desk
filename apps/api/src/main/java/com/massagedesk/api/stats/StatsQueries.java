package com.massagedesk.api.stats;

import com.massagedesk.api.booking.VisitRule;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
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

    record ServiceRevenue(UUID serviceId, String name, int durationMin, long appointments, BigDecimal revenue) {
    }

    record RepeatClients(long clients, long repeatClients) {
    }

    private static final String TOTALS_SQL = """
            select count(*) filter (where a.status <> 'cancelled') as appointments,
                   count(*) filter (where a.status <> 'cancelled' and a.source = 'bot') as bot_appointments,
                   count(*) filter (where a.status <> 'cancelled' and a.source = 'manual') as manual_appointments,
                   count(*) filter (where a.status = 'no_show') as no_shows,
                   count(*) filter (where %1$s) as visits,
                   coalesce(sum(s.price) filter (where %1$s), 0.00) as revenue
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

    private static final String SERVICE_REVENUE_SQL = """
            select s.id, s.name, s.duration_min,
                   count(*) as appointments,
                   coalesce(sum(s.price) filter (where %s), 0.00) as revenue
            from appointments a join services s on s.id = a.service_id
            where a.status <> 'cancelled'
              and lower(a.period) >= cast(:rangeStart as timestamptz)
              and lower(a.period) < cast(:rangeEnd as timestamptz)
            group by s.id, s.name, s.duration_min
            order by revenue desc, appointments desc, s.name asc, s.id asc
            """.formatted(VisitRule.SQL);

    private static final String REPEAT_CLIENTS_SQL = """
            select count(*) as clients,
                   count(*) filter (where pc.is_repeat) as repeat_clients
            from (select b.client_id,
                         exists (select 1 from appointments a
                                 where a.client_id = b.client_id
                                   and lower(a.period) < cast(:rangeStart as timestamptz)
                                   and %s) as is_repeat
                  from appointments b
                  where b.status <> 'cancelled'
                    and lower(b.period) >= cast(:rangeStart as timestamptz)
                    and lower(b.period) < cast(:rangeEnd as timestamptz)
                  group by b.client_id) pc
            """.formatted(VisitRule.SQL);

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

    List<ServiceRevenue> serviceRevenue(StatsRange range, Instant now) {
        Objects.requireNonNull(now, "now");
        return inRange(SERVICE_REVENUE_SQL, range)
                .param("now", now.atOffset(ZoneOffset.UTC))
                .query((rs, rowNum) -> new ServiceRevenue(
                        rs.getObject("id", UUID.class),
                        rs.getString("name"),
                        rs.getInt("duration_min"),
                        rs.getLong("appointments"),
                        rs.getBigDecimal("revenue")))
                .list();
    }

    RepeatClients repeatClients(StatsRange range, Instant now) {
        Objects.requireNonNull(now, "now");
        return inRange(REPEAT_CLIENTS_SQL, range)
                .param("now", now.atOffset(ZoneOffset.UTC))
                .query((rs, rowNum) -> new RepeatClients(
                        rs.getLong("clients"),
                        rs.getLong("repeat_clients")))
                .single();
    }

    private JdbcClient.StatementSpec inRange(String sql, StatsRange range) {
        Objects.requireNonNull(range, "range");
        return jdbc.sql(sql)
                .param("rangeStart", range.start().atOffset(ZoneOffset.UTC))
                .param("rangeEnd", range.end().atOffset(ZoneOffset.UTC));
    }
}
