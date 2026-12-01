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
import java.util.UUID;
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

    @Test
    void totalsOfEmptyWeekKeepTwoDecimalsInRevenue() {
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.EMPTY_WEEK, StatsFixture.ZONE);

        assertThat(queries.totals(range, NOW).revenue()).isEqualTo(new BigDecimal("0.00"));
        assertThat(queries.totals(StatsPeriod.WEEK.range(StatsFixture.FUTURE_WEEK, StatsFixture.ZONE), NOW).revenue())
                .isEqualTo(new BigDecimal("0.00"));
    }

    @Test
    void totalsIncludeBookingAtRangeStartAndIgnoreCancelledManualOnes() {
        StatsFixture.insertEdges(jdbc);
        StatsRange week = StatsPeriod.WEEK.range(StatsFixture.EDGE_WEEK, StatsFixture.ZONE);
        StatsRange previous = StatsPeriod.WEEK.previous(StatsFixture.EDGE_WEEK, StatsFixture.ZONE);

        Totals current = queries.totals(week, StatsFixture.EDGE_NOW_AT_END);
        Totals before = queries.totals(previous, StatsFixture.EDGE_NOW_AT_END);

        assertThat(current.appointments()).isEqualTo(5);
        assertThat(current.botAppointments()).isEqualTo(4);
        assertThat(current.manualAppointments()).isEqualTo(1);
        assertThat(current.noShows()).isZero();
        assertThat(before.appointments()).isEqualTo(2);
        assertThat(before.botAppointments()).isEqualTo(2);
        assertThat(before.manualAppointments()).isZero();
        assertThat(before.noShows()).isEqualTo(1);
        assertThat(before.visits()).isEqualTo(1);
        assertThat(before.revenue()).isEqualByComparingTo("5000.00");
    }

    @Test
    void confirmedBookingIsAVisitOnlyOnceItHasEnded() {
        StatsFixture.insertEdges(jdbc);
        StatsRange week = StatsPeriod.WEEK.range(StatsFixture.EDGE_WEEK, StatsFixture.ZONE);

        // 09:00Z-10:00Z ends exactly now: a visit; 12:00Z-13:00Z has not started
        Totals atEnd = queries.totals(week, StatsFixture.EDGE_NOW_AT_END);
        assertThat(atEnd.visits()).isEqualTo(4);
        assertThat(atEnd.revenue()).isEqualByComparingTo("20000.00");

        // 12:00Z-13:00Z is in progress: not a visit
        Totals inProgress = queries.totals(week, StatsFixture.EDGE_NOW_IN_PROGRESS);
        assertThat(inProgress.visits()).isEqualTo(4);
        assertThat(inProgress.revenue()).isEqualByComparingTo("20000.00");

        // 12:00Z-13:00Z ends exactly now: a visit
        Totals after = queries.totals(week, StatsFixture.EDGE_NOW_AFTER);
        assertThat(after.visits()).isEqualTo(5);
        assertThat(after.revenue()).isEqualByComparingTo("25000.00");
    }

    @Test
    void serviceRevenueCountsBookingsInProgressWithoutRevenue() {
        StatsFixture.insertEdges(jdbc);
        StatsRange week = StatsPeriod.WEEK.range(StatsFixture.EDGE_WEEK, StatsFixture.ZONE);

        assertThat(queries.serviceRevenue(week, StatsFixture.EDGE_NOW_IN_PROGRESS)).satisfiesExactly(only -> {
            assertThat(only.name()).isEqualTo("Stats Edge");
            assertThat(only.appointments()).isEqualTo(5);
            assertThat(only.revenue()).isEqualByComparingTo("20000.00");
        });
    }

    @Test
    void repeatClientsIgnoreCancelledBookingsAndPriorBookingsThatAreNotVisits() {
        StatsFixture.insertEdges(jdbc);
        StatsRange week = StatsPeriod.WEEK.range(StatsFixture.EDGE_WEEK, StatsFixture.ZONE);
        StatsRange previous = StatsPeriod.WEEK.previous(StatsFixture.EDGE_WEEK, StatsFixture.ZONE);

        // e1 (only cancelled) is not a client of the week; e2 has a cancelled and a no-show before (not repeat);
        // e3 starts exactly at the week start (not before it); e4 has a visit that started before; e5, e6 are new
        assertThat(queries.repeatClients(week, StatsFixture.EDGE_NOW_AT_END)).isEqualTo(new RepeatClients(5, 1));
        assertThat(queries.repeatClients(previous, StatsFixture.EDGE_NOW_AT_END)).isEqualTo(new RepeatClients(2, 0));
    }

    @Test
    void serviceRevenueOrdersByRevenueThenBookingsThenNameThenId() {
        StatsFixture.OrderIds order = StatsFixture.insertOrdering(jdbc);
        StatsRange week = StatsPeriod.WEEK.range(StatsFixture.ORDER_WEEK, StatsFixture.ZONE);
        List<UUID> twins = jdbc.queryForList(
                "select id from services where name = 'Stats Order Twin' order by id", UUID.class);

        List<ServiceRevenue> services = queries.serviceRevenue(week, NOW);

        assertThat(services).extracting(ServiceRevenue::serviceId).containsExactly(
                order.one(), order.two(), order.alpha(), order.zeta(), twins.get(0), twins.get(1));
        assertThat(services).extracting(ServiceRevenue::appointments).containsExactly(2L, 1L, 1L, 1L, 1L, 1L);
        assertThat(twins).containsExactlyInAnyOrder(order.twinX(), order.twinY());
    }
}
