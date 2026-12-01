package com.massagedesk.api.stats;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.Locale;

/** Calendar period of dashboard statistics: ISO week, calendar month or calendar quarter. */
enum StatsPeriod {
    WEEK,
    MONTH,
    QUARTER;

    String param() {
        return name().toLowerCase(Locale.ROOT);
    }

    static StatsPeriod fromParam(String value) {
        for (StatsPeriod period : values()) {
            if (period.param().equals(value)) {
                return period;
            }
        }
        throw new IllegalArgumentException("unknown period");
    }

    LocalDate firstDay(LocalDate day) {
        return switch (this) {
            case WEEK -> day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            case MONTH -> day.withDayOfMonth(1);
            case QUARTER -> LocalDate.of(day.getYear(), (day.getMonthValue() - 1) / 3 * 3 + 1, 1);
        };
    }

    LocalDate lastDay(LocalDate day) {
        return switch (this) {
            case WEEK -> firstDay(day).plusDays(6);
            case MONTH -> firstDay(day).plusMonths(1).minusDays(1);
            case QUARTER -> firstDay(day).plusMonths(3).minusDays(1);
        };
    }

    StatsRange range(LocalDate day, ZoneId zone) {
        return StatsRange.of(firstDay(day), lastDay(day), zone);
    }

    StatsRange previous(LocalDate day, ZoneId zone) {
        return range(firstDay(day).minusDays(1), zone);
    }
}
