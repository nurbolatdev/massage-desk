package com.massagedesk.api.stats;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;

class StatsPeriodTests {

    private static final ZoneId ZONE = ZoneId.of("Asia/Tashkent");

    private static LocalDate d(String iso) {
        return LocalDate.parse(iso);
    }

    private static void assertDays(StatsRange range, String from, String to) {
        assertThat(range.from()).isEqualTo(d(from));
        assertThat(range.to()).isEqualTo(d(to));
    }

    @Test
    void weekRunsMondayToSundayWithPreviousWeek() {
        StatsRange range = StatsPeriod.WEEK.range(d("2019-03-13"), ZONE);
        assertDays(range, "2019-03-11", "2019-03-17");
        assertDays(StatsPeriod.WEEK.previous(d("2019-03-13"), ZONE), "2019-03-04", "2019-03-10");
        assertThat(range.start()).isEqualTo(Instant.parse("2019-03-10T19:00:00Z"));
        assertThat(range.end()).isEqualTo(Instant.parse("2019-03-17T19:00:00Z"));
    }

    @Test
    void weekCanStartInThePreviousYear() {
        assertDays(StatsPeriod.WEEK.range(d("2025-01-01"), ZONE), "2024-12-30", "2025-01-05");
    }

    @Test
    void monthIsComparedWithTheWholePreviousMonth() {
        assertDays(StatsPeriod.MONTH.range(d("2024-02-10"), ZONE), "2024-02-01", "2024-02-29");
        assertDays(StatsPeriod.MONTH.previous(d("2024-02-10"), ZONE), "2024-01-01", "2024-01-31");
        assertDays(StatsPeriod.MONTH.previous(d("2024-03-31"), ZONE), "2024-02-01", "2024-02-29");
    }

    @Test
    void quarterCoversThreeCalendarMonths() {
        assertDays(StatsPeriod.QUARTER.range(d("2024-05-15"), ZONE), "2024-04-01", "2024-06-30");
        assertDays(StatsPeriod.QUARTER.previous(d("2024-05-15"), ZONE), "2024-01-01", "2024-03-31");
        assertDays(StatsPeriod.QUARTER.previous(d("2024-01-02"), ZONE), "2023-10-01", "2023-12-31");
        assertDays(StatsPeriod.QUARTER.range(d("2024-12-31"), ZONE), "2024-10-01", "2024-12-31");
    }

    @Test
    void dayAcrossDaylightSavingChangeIsShorter() {
        StatsRange range = StatsRange.of(d("2024-03-31"), d("2024-03-31"), ZoneId.of("Europe/Berlin"));
        assertThat(Duration.between(range.start(), range.end())).isEqualTo(Duration.ofHours(23));
    }

    @Test
    void daysListsEveryLocalDay() {
        var days = StatsPeriod.WEEK.range(d("2019-03-13"), ZONE).days();
        assertThat(days).hasSize(7);
        assertThat(days.get(0)).isEqualTo(d("2019-03-11"));
        assertThat(days.get(6)).isEqualTo(d("2019-03-17"));
    }

    @Test
    void parsesPeriodParam() {
        assertThat(StatsPeriod.fromParam("week")).isEqualTo(StatsPeriod.WEEK);
        assertThat(StatsPeriod.fromParam("quarter")).isEqualTo(StatsPeriod.QUARTER);
        assertThatThrownBy(() -> StatsPeriod.fromParam("year")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> StatsPeriod.fromParam(null)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rangeRejectsFromAfterTo() {
        assertThatThrownBy(() -> StatsRange.of(d("2019-03-12"), d("2019-03-11"), ZONE))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
