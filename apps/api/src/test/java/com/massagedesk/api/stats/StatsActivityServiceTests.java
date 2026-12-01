package com.massagedesk.api.stats;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.settings.SettingsService;
import com.massagedesk.api.stats.StatsActivityService.ActivityView;
import com.massagedesk.api.stats.StatsActivityService.WeekdayHours;
import com.massagedesk.api.stats.StatsBusyHoursQueries.HourCount;
import com.massagedesk.api.stats.StatsFunnelQueries.Funnel;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Collections;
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
class StatsActivityServiceTests {

    @Autowired
    private StatsActivityService service;

    @Autowired
    private StatsBusyHoursQueries busyHoursQueries;

    @Autowired
    private StatsResponseTimeQueries responseTimeQueries;

    @Autowired
    private StatsFunnelQueries funnelQueries;

    @Autowired
    private SettingsService settings;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc.update("update settings set time_zone = 'Asia/Tashkent'");
        StatsFixture.Ids ids = StatsFixture.insert(jdbc);
        StatsFixture.insertActivity(jdbc, ids);
    }

    @Test
    void activityForWeekAssemblesBusyHoursFirstResponseTimesAndFunnel() {
        ActivityView view = service.activity(StatsPeriod.WEEK, StatsFixture.WEEK);

        assertThat(view.period()).isEqualTo(StatsPeriod.WEEK);
        assertThat(view.zone()).isEqualTo(StatsFixture.ZONE);
        assertThat(view.current().from()).isEqualTo(LocalDate.of(2019, 3, 11));
        assertThat(view.current().to()).isEqualTo(LocalDate.of(2019, 3, 17));
        assertThat(view.previous().from()).isEqualTo(LocalDate.of(2019, 3, 4));
        assertThat(view.previous().to()).isEqualTo(LocalDate.of(2019, 3, 10));

        assertThat(view.busyHours()).hasSize(7);
        assertThat(view.busyHours()).extracting(WeekdayHours::weekday)
                .containsExactly(1, 2, 3, 4, 5, 6, 7);
        assertThat(view.busyHours()).allSatisfy(row -> assertThat(row.appointments()).hasSize(24));
        assertThat(view.busyHours().get(0).appointments().get(0)).isEqualTo(1L);
        assertThat(view.busyHours().get(1).appointments().get(10)).isEqualTo(1L);
        assertThat(view.busyHours().get(2).appointments().get(10)).isEqualTo(1L);
        assertThat(view.busyHours().get(4).appointments().get(10)).isEqualTo(1L);
        assertThat(view.busyHours().get(6).appointments().get(21)).isEqualTo(1L);
        long totalCells = view.busyHours().stream()
                .flatMap(row -> row.appointments().stream())
                .mapToLong(Long::longValue)
                .sum();
        assertThat(totalCells).isEqualTo(5L);

        assertThat(view.firstResponseSeconds()).isEqualTo(83L);
        assertThat(view.previousFirstResponseSeconds()).isEqualTo(90L);
        assertThat(view.funnel()).isEqualTo(new Funnel(2, 1, 1, 1));
    }

    @Test
    void activityDefaultsDateToTodayInMasterTimeZone() {
        ActivityView view = service.activity(StatsPeriod.WEEK, null);

        assertThat(view.period()).isEqualTo(StatsPeriod.WEEK);
        assertThat(view.zone()).isEqualTo(StatsFixture.ZONE);
        assertThat(view.current().from()).isEqualTo(LocalDate.of(2026, 11, 2));
        assertThat(view.current().to()).isEqualTo(LocalDate.of(2026, 11, 8));
        assertThat(view.previous().from()).isEqualTo(LocalDate.of(2026, 10, 26));
        assertThat(view.previous().to()).isEqualTo(LocalDate.of(2026, 11, 1));
    }

    @Test
    void activityDefaultsDateToMasterLocalDayWhenUtcIsStillPreviousDay() {
        Clock lateSunday = Clock.fixed(Instant.parse("2026-11-01T22:00:00Z"), ZoneOffset.UTC);
        StatsActivityService shifted = new StatsActivityService(
                busyHoursQueries, responseTimeQueries, funnelQueries, settings, lateSunday);

        ActivityView view = shifted.activity(StatsPeriod.WEEK, null);

        assertThat(view.current().from()).isEqualTo(LocalDate.of(2026, 11, 2));
        assertThat(view.current().to()).isEqualTo(LocalDate.of(2026, 11, 8));
    }

    @Test
    void activityForEmptyWeekReturnsAllZerosAndNullResponseTimes() {
        ActivityView view = service.activity(StatsPeriod.WEEK, StatsFixture.EMPTY_WEEK);

        assertThat(view.busyHours()).hasSize(7);
        assertThat(view.busyHours()).extracting(WeekdayHours::weekday)
                .containsExactly(1, 2, 3, 4, 5, 6, 7);
        assertThat(view.busyHours())
                .flatExtracting(WeekdayHours::appointments)
                .hasSize(168)
                .containsOnly(0L);
        assertThat(view.firstResponseSeconds()).isNull();
        assertThat(view.previousFirstResponseSeconds()).isNull();
        assertThat(view.funnel()).isEqualTo(new Funnel(0, 0, 0, 0));
    }

    @Test
    void activityForMonthCoversWholeCalendarMonthWithSevenByTwentyFourGrid() {
        ActivityView view = service.activity(StatsPeriod.MONTH, StatsFixture.WEEK);

        assertThat(view.period()).isEqualTo(StatsPeriod.MONTH);
        assertThat(view.current().from()).isEqualTo(LocalDate.of(2019, 3, 1));
        assertThat(view.current().to()).isEqualTo(LocalDate.of(2019, 3, 31));
        assertThat(view.previous().from()).isEqualTo(LocalDate.of(2019, 2, 1));
        assertThat(view.previous().to()).isEqualTo(LocalDate.of(2019, 2, 28));
        assertThat(view.busyHours()).hasSize(7);
        assertThat(view.busyHours()).allSatisfy(row -> assertThat(row.appointments()).hasSize(24));
        long totalCells = view.busyHours().stream()
                .flatMap(row -> row.appointments().stream())
                .mapToLong(Long::longValue)
                .sum();
        assertThat(totalCells).isEqualTo(8L);
        assertThat(view.firstResponseSeconds()).isEqualTo(90L);
        assertThat(view.previousFirstResponseSeconds()).isNull();
    }

    @Test
    void fillWeekPlacesCountsAtWeekdayAndHourAndZerosEverywhereElse() {
        List<WeekdayHours> grid = StatsActivityService.fillWeek(
                List.of(new HourCount(3, 10, 2), new HourCount(7, 23, 1)));

        assertThat(grid).hasSize(7);
        assertThat(grid).extracting(WeekdayHours::weekday)
                .containsExactly(1, 2, 3, 4, 5, 6, 7);
        for (int r = 0; r < 7; r++) {
            List<Long> hours = grid.get(r).appointments();
            assertThat(hours).hasSize(24);
            for (int h = 0; h < 24; h++) {
                long expected = (r == 2 && h == 10) ? 2L : (r == 6 && h == 23) ? 1L : 0L;
                assertThat(hours.get(h)).isEqualTo(expected);
            }
        }
    }

    @Test
    void fillWeekReturnsSevenByTwentyFourZerosWhenInputIsEmpty() {
        List<WeekdayHours> grid = StatsActivityService.fillWeek(List.of());

        assertThat(grid).hasSize(7);
        assertThat(grid).extracting(WeekdayHours::weekday)
                .containsExactly(1, 2, 3, 4, 5, 6, 7);
        assertThat(grid)
                .flatExtracting(WeekdayHours::appointments)
                .hasSize(168)
                .containsOnly(0L);
    }

    @Test
    void weekdayHoursRejectsWrongHourListSizeOrWeekday() {
        assertThatThrownBy(() -> new WeekdayHours(1, Collections.nCopies(23, 0L)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new WeekdayHours(1, Collections.nCopies(25, 0L)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new WeekdayHours(0, Collections.nCopies(24, 0L)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new WeekdayHours(8, Collections.nCopies(24, 0L)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void activityIsReadInOneRepeatableReadSnapshot() throws NoSuchMethodException {
        Transactional transactional = StatsActivityService.class
                .getDeclaredMethod("activity", StatsPeriod.class, LocalDate.class)
                .getAnnotation(Transactional.class);

        assertThat(transactional.readOnly()).isTrue();
        assertThat(transactional.isolation()).isEqualTo(Isolation.REPEATABLE_READ);
    }
}
