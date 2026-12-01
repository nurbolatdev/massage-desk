package com.massagedesk.api.stats;

import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.settings.SettingsService;
import com.massagedesk.api.stats.StatsQueries.DayCount;
import com.massagedesk.api.stats.StatsQueries.RepeatClients;
import com.massagedesk.api.stats.StatsQueries.ServiceRevenue;
import com.massagedesk.api.stats.StatsService.OverviewView;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@Transactional
class StatsServiceTests {

    @Autowired
    private StatsService service;

    @Autowired
    private StatsQueries queries;

    @Autowired
    private SettingsService settings;

    @Autowired
    private JdbcTemplate jdbc;

    private StatsFixture.Ids ids;

    @BeforeEach
    void setUp() {
        jdbc.update("update settings set time_zone = 'Asia/Tashkent'");
        ids = StatsFixture.insert(jdbc);
    }

    @Test
    void overviewForWeekAssemblesCurrentPreviousDailyServiceAndRepeatCounts() {
        OverviewView view = service.overview(StatsPeriod.WEEK, StatsFixture.WEEK);

        assertThat(view.period()).isEqualTo(StatsPeriod.WEEK);
        assertThat(view.zone()).isEqualTo(StatsFixture.ZONE);
        assertThat(view.current().from()).isEqualTo(LocalDate.of(2019, 3, 11));
        assertThat(view.current().to()).isEqualTo(LocalDate.of(2019, 3, 17));
        assertThat(view.previous().from()).isEqualTo(LocalDate.of(2019, 3, 4));
        assertThat(view.previous().to()).isEqualTo(LocalDate.of(2019, 3, 10));

        assertThat(view.currentTotals().appointments()).isEqualTo(4);
        assertThat(view.currentTotals().botAppointments()).isEqualTo(3);
        assertThat(view.currentTotals().manualAppointments()).isEqualTo(1);
        assertThat(view.currentTotals().noShows()).isEqualTo(1);
        assertThat(view.currentTotals().visits()).isEqualTo(3);
        assertThat(view.currentTotals().revenue()).isEqualByComparingTo("32000.00");

        assertThat(view.previousTotals().appointments()).isEqualTo(2);
        assertThat(view.previousTotals().visits()).isEqualTo(2);
        assertThat(view.previousTotals().revenue()).isEqualByComparingTo("16000.00");

        assertThat(view.days()).containsExactly(
                new DayCount(LocalDate.of(2019, 3, 11), 1, 0),
                new DayCount(LocalDate.of(2019, 3, 12), 0, 1),
                new DayCount(LocalDate.of(2019, 3, 13), 1, 0),
                new DayCount(LocalDate.of(2019, 3, 14), 0, 0),
                new DayCount(LocalDate.of(2019, 3, 15), 0, 0),
                new DayCount(LocalDate.of(2019, 3, 16), 0, 0),
                new DayCount(LocalDate.of(2019, 3, 17), 1, 0));

        assertThat(view.services()).extracting(ServiceRevenue::serviceId)
                .containsExactly(ids.serviceA(), ids.serviceB());
        assertThat(view.repeatClients()).isEqualTo(new RepeatClients(3, 2));
    }

    @Test
    void overviewDefaultsDateToTodayInMasterTimeZone() {
        OverviewView view = service.overview(StatsPeriod.WEEK, null);

        assertThat(view.period()).isEqualTo(StatsPeriod.WEEK);
        assertThat(view.zone()).isEqualTo(StatsFixture.ZONE);
        assertThat(view.current().from()).isEqualTo(LocalDate.of(2026, 11, 2));
        assertThat(view.current().to()).isEqualTo(LocalDate.of(2026, 11, 8));
        assertThat(view.previous().from()).isEqualTo(LocalDate.of(2026, 10, 26));
        assertThat(view.previous().to()).isEqualTo(LocalDate.of(2026, 11, 1));
        assertThat(view.days()).hasSize(7);
        assertThat(view.days().get(0).day()).isEqualTo(LocalDate.of(2026, 11, 2));
        assertThat(view.days().get(6).day()).isEqualTo(LocalDate.of(2026, 11, 8));
    }

    @Test
    void overviewForMonthCoversWholeCalendarMonthAndPreviousMonth() {
        OverviewView view = service.overview(StatsPeriod.MONTH, StatsFixture.WEEK);

        assertThat(view.period()).isEqualTo(StatsPeriod.MONTH);
        assertThat(view.current().from()).isEqualTo(LocalDate.of(2019, 3, 1));
        assertThat(view.current().to()).isEqualTo(LocalDate.of(2019, 3, 31));
        assertThat(view.previous().from()).isEqualTo(LocalDate.of(2019, 2, 1));
        assertThat(view.previous().to()).isEqualTo(LocalDate.of(2019, 2, 28));
        assertThat(view.days()).hasSize(31);
        assertThat(view.days().get(0).day()).isEqualTo(LocalDate.of(2019, 3, 1));
        assertThat(view.days().get(30).day()).isEqualTo(LocalDate.of(2019, 3, 31));
        assertThat(view.currentTotals().appointments()).isEqualTo(7);
    }

    @Test
    void overviewForQuarterCoversNinetyDaysOfFirstQuarter() {
        OverviewView view = service.overview(StatsPeriod.QUARTER, StatsFixture.WEEK);

        assertThat(view.period()).isEqualTo(StatsPeriod.QUARTER);
        assertThat(view.current().from()).isEqualTo(LocalDate.of(2019, 1, 1));
        assertThat(view.current().to()).isEqualTo(LocalDate.of(2019, 3, 31));
        assertThat(view.previous().from()).isEqualTo(LocalDate.of(2018, 10, 1));
        assertThat(view.previous().to()).isEqualTo(LocalDate.of(2018, 12, 31));
        assertThat(view.days()).hasSize(90);
        assertThat(view.days().get(0).day()).isEqualTo(LocalDate.of(2019, 1, 1));
        assertThat(view.days().get(89).day()).isEqualTo(LocalDate.of(2019, 3, 31));
    }

    @Test
    void fillDaysReturnsZeroEntriesWhenCountedIsEmpty() {
        StatsRange range = StatsPeriod.WEEK.range(StatsFixture.WEEK, StatsFixture.ZONE);

        List<DayCount> days = StatsService.fillDays(range, List.of());

        assertThat(days).containsExactly(
                new DayCount(LocalDate.of(2019, 3, 11), 0, 0),
                new DayCount(LocalDate.of(2019, 3, 12), 0, 0),
                new DayCount(LocalDate.of(2019, 3, 13), 0, 0),
                new DayCount(LocalDate.of(2019, 3, 14), 0, 0),
                new DayCount(LocalDate.of(2019, 3, 15), 0, 0),
                new DayCount(LocalDate.of(2019, 3, 16), 0, 0),
                new DayCount(LocalDate.of(2019, 3, 17), 0, 0));
    }

    @Test
    void overviewDefaultsDateToTheMasterLocalDayWhenUtcIsStillThePreviousDay() {
        // 2026-11-01T22:00Z is Sunday 22:00 in UTC but Monday 2026-11-02 03:00 in Asia/Tashkent
        Clock lateSunday = Clock.fixed(Instant.parse("2026-11-01T22:00:00Z"), ZoneOffset.UTC);
        StatsService shifted = new StatsService(queries, settings, lateSunday);

        OverviewView view = shifted.overview(StatsPeriod.WEEK, null);

        assertThat(view.current().from()).isEqualTo(LocalDate.of(2026, 11, 2));
        assertThat(view.current().to()).isEqualTo(LocalDate.of(2026, 11, 8));
    }

    @Test
    void overviewIsReadInOneRepeatableReadSnapshot() throws NoSuchMethodException {
        Transactional transactional = StatsService.class
                .getDeclaredMethod("overview", StatsPeriod.class, LocalDate.class)
                .getAnnotation(Transactional.class);

        assertThat(transactional.readOnly()).isTrue();
        assertThat(transactional.isolation()).isEqualTo(Isolation.REPEATABLE_READ);
    }
}
