package com.massagedesk.api.stats;

import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.stats.StatsBusyHoursQueries.HourCount;
import java.time.ZoneId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@Transactional
class StatsBusyHoursQueriesTests {

    @Autowired
    private StatsBusyHoursQueries queries;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc.update("update settings set time_zone = 'Asia/Tashkent'");
        StatsFixture.insert(jdbc);
    }

    @Test
    void busyHoursCountsWeekByIsoWeekdayAndLocalStartHour() {
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.WEEK, StatsFixture.ZONE);

        assertThat(queries.busyHours(range, StatsFixture.ZONE)).containsExactly(
                new HourCount(1, 0, 1),
                new HourCount(2, 10, 1),
                new HourCount(3, 10, 1),
                new HourCount(7, 21, 1));
    }

    @Test
    void busyHoursAggregatesCellsAcrossMonth() {
        StatsRange range = StatsPeriod.MONTH.range(StatsFixture.WEEK, StatsFixture.ZONE);

        assertThat(queries.busyHours(range, StatsFixture.ZONE)).containsExactly(
                new HourCount(1, 0, 2),
                new HourCount(2, 10, 1),
                new HourCount(3, 10, 2),
                new HourCount(7, 21, 1),
                new HourCount(7, 23, 1));
    }

    @Test
    void busyHoursUsesRequestedTimeZoneRatherThanUtc() {
        ZoneId berlin = ZoneId.of("Europe/Berlin");
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.WEEK, berlin);

        assertThat(queries.busyHours(range, berlin)).containsExactly(
                new HourCount(2, 6, 1),
                new HourCount(3, 6, 1),
                new HourCount(7, 17, 1),
                new HourCount(7, 20, 1));
    }

    @Test
    void busyHoursReturnsEmptyListForEmptyWeek() {
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.EMPTY_WEEK, StatsFixture.ZONE);

        assertThat(queries.busyHours(range, StatsFixture.ZONE)).isEmpty();
    }

    @Test
    void busyHoursIncludesUpcomingAndBoundaryStartAndExcludesCancelled() {
        StatsRange future = StatsPeriod.WEEK.range(StatsFixture.FUTURE_WEEK, StatsFixture.ZONE);
        assertThat(queries.busyHours(future, StatsFixture.ZONE))
                .containsExactly(new HourCount(2, 10, 1));

        StatsFixture.insertEdges(jdbc);
        StatsRange edgeWeek = StatsPeriod.WEEK.range(StatsFixture.EDGE_WEEK, StatsFixture.ZONE);
        assertThat(queries.busyHours(edgeWeek, StatsFixture.ZONE)).containsExactly(
                new HourCount(1, 0, 1),
                new HourCount(2, 12, 1),
                new HourCount(3, 14, 1),
                new HourCount(3, 17, 1),
                new HourCount(4, 10, 1));
    }
}
