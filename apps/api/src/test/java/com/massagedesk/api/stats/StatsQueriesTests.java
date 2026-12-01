package com.massagedesk.api.stats;

import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.stats.StatsQueries.DayCount;
import com.massagedesk.api.stats.StatsQueries.Totals;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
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
class StatsQueriesTests {

    private static final Instant NOW = FixedClockConfiguration.NOW;

    @Autowired
    private StatsQueries queries;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc.update("update settings set time_zone = 'Asia/Tashkent'");
        StatsFixture.insert(jdbc);
    }

    @Test
    void totalsCountsWeekInMasterTimeZone() {
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.WEEK, StatsFixture.ZONE);

        Totals totals = queries.totals(range, NOW);

        assertThat(totals.appointments()).isEqualTo(4);
        assertThat(totals.botAppointments()).isEqualTo(3);
        assertThat(totals.manualAppointments()).isEqualTo(1);
        assertThat(totals.noShows()).isEqualTo(1);
        assertThat(totals.visits()).isEqualTo(3);
        assertThat(totals.revenue()).isEqualByComparingTo("32000.00");
    }

    @Test
    void totalsCountsPreviousWeek() {
        StatsRange range = StatsPeriod.WEEK.previous(StatsFixture.WEEK, StatsFixture.ZONE);

        Totals totals = queries.totals(range, NOW);

        assertThat(totals.appointments()).isEqualTo(2);
        assertThat(totals.botAppointments()).isEqualTo(1);
        assertThat(totals.manualAppointments()).isEqualTo(1);
        assertThat(totals.noShows()).isZero();
        assertThat(totals.visits()).isEqualTo(2);
        assertThat(totals.revenue()).isEqualByComparingTo("16000.00");
    }

    @Test
    void totalsExcludesUpcomingConfirmedBookingFromVisitsAndRevenue() {
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.FUTURE_WEEK, StatsFixture.ZONE);

        Totals totals = queries.totals(range, NOW);

        assertThat(totals.appointments()).isEqualTo(1);
        assertThat(totals.botAppointments()).isEqualTo(1);
        assertThat(totals.manualAppointments()).isZero();
        assertThat(totals.noShows()).isZero();
        assertThat(totals.visits()).isZero();
        assertThat(totals.revenue()).isEqualByComparingTo(BigDecimal.ZERO);
    }

    @Test
    void totalsReturnsZerosForEmptyWeek() {
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.EMPTY_WEEK, StatsFixture.ZONE);

        Totals totals = queries.totals(range, NOW);

        assertThat(totals.appointments()).isZero();
        assertThat(totals.botAppointments()).isZero();
        assertThat(totals.manualAppointments()).isZero();
        assertThat(totals.noShows()).isZero();
        assertThat(totals.visits()).isZero();
        assertThat(totals.revenue()).isEqualByComparingTo(BigDecimal.ZERO);
    }

    @Test
    void dailyCountsGroupsByLocalDayAndExcludesCancelled() {
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.WEEK, StatsFixture.ZONE);

        assertThat(queries.dailyCounts(range, StatsFixture.ZONE)).containsExactly(
                new DayCount(LocalDate.of(2019, 3, 11), 1, 0),
                new DayCount(LocalDate.of(2019, 3, 12), 0, 1),
                new DayCount(LocalDate.of(2019, 3, 13), 1, 0),
                new DayCount(LocalDate.of(2019, 3, 17), 1, 0));
    }

    @Test
    void dailyCountsUsesRequestedTimeZoneRatherThanUtc() {
        ZoneId berlin = ZoneId.of("Europe/Berlin");
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.WEEK, berlin);

        assertThat(queries.dailyCounts(range, berlin)).containsExactly(
                new DayCount(LocalDate.of(2019, 3, 12), 0, 1),
                new DayCount(LocalDate.of(2019, 3, 13), 1, 0),
                new DayCount(LocalDate.of(2019, 3, 17), 2, 0));
    }
}
