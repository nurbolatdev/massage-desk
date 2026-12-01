package com.massagedesk.api.stats;

import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.stats.StatsQueries.DayCount;
import com.massagedesk.api.stats.StatsQueries.RepeatClients;
import com.massagedesk.api.stats.StatsQueries.ServiceRevenue;
import com.massagedesk.api.stats.StatsQueries.Totals;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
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

    private StatsFixture.Ids ids;

    @BeforeEach
    void setUp() {
        jdbc.update("update settings set time_zone = 'Asia/Tashkent'");
        ids = StatsFixture.insert(jdbc);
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

    @Test
    void serviceRevenueCountsBookingsAndVisitRevenueOrderedByRevenue() {
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.WEEK, StatsFixture.ZONE);

        List<ServiceRevenue> services = queries.serviceRevenue(range, NOW);

        assertThat(services).satisfiesExactly(
                first -> {
                    assertThat(first.serviceId()).isEqualTo(ids.serviceA());
                    assertThat(first.name()).isEqualTo("Stats Full");
                    assertThat(first.durationMin()).isEqualTo(90);
                    assertThat(first.appointments()).isEqualTo(3);
                    assertThat(first.revenue()).isEqualByComparingTo("24000.00");
                },
                second -> {
                    assertThat(second.serviceId()).isEqualTo(ids.serviceB());
                    assertThat(second.name()).isEqualTo("Stats Back");
                    assertThat(second.durationMin()).isEqualTo(60);
                    assertThat(second.appointments()).isEqualTo(1);
                    assertThat(second.revenue()).isEqualByComparingTo("8000.00");
                });
    }

    @Test
    void serviceRevenueHandlesUpcomingAndEmptyWeeks() {
        StatsRange future = StatsPeriod.WEEK.range(StatsFixture.FUTURE_WEEK, StatsFixture.ZONE);
        StatsRange empty = StatsPeriod.WEEK.range(StatsFixture.EMPTY_WEEK, StatsFixture.ZONE);

        assertThat(queries.serviceRevenue(future, NOW)).satisfiesExactly(
                only -> {
                    assertThat(only.serviceId()).isEqualTo(ids.serviceB());
                    assertThat(only.name()).isEqualTo("Stats Back");
                    assertThat(only.durationMin()).isEqualTo(60);
                    assertThat(only.appointments()).isEqualTo(1);
                    assertThat(only.revenue()).isEqualByComparingTo(BigDecimal.ZERO);
                });
        assertThat(queries.serviceRevenue(empty, NOW)).isEmpty();
    }

    @Test
    void serviceRevenueIncludesInactiveServices() {
        jdbc.update("update services set active = false where id = ?", ids.serviceA());
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.WEEK, StatsFixture.ZONE);

        List<ServiceRevenue> services = queries.serviceRevenue(range, NOW);

        assertThat(services).extracting(ServiceRevenue::serviceId)
                .containsExactly(ids.serviceA(), ids.serviceB());
    }

    @Test
    void repeatClientsCountsClientsWithVisitBeforePeriodStart() {
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.WEEK, StatsFixture.ZONE);

        assertThat(queries.repeatClients(range, NOW)).isEqualTo(new RepeatClients(3, 2));
    }

    @Test
    void repeatClientsHandlesWeekWithoutPriorVisitsAndEmptyWeek() {
        StatsRange previous = StatsPeriod.WEEK.previous(StatsFixture.WEEK, StatsFixture.ZONE);
        StatsRange empty = StatsPeriod.WEEK.range(StatsFixture.EMPTY_WEEK, StatsFixture.ZONE);

        assertThat(queries.repeatClients(previous, NOW)).isEqualTo(new RepeatClients(2, 0));
        assertThat(queries.repeatClients(empty, NOW)).isEqualTo(new RepeatClients(0, 0));
    }
}
