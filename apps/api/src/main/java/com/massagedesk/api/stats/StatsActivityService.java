package com.massagedesk.api.stats;

import com.massagedesk.api.settings.SettingsService;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Busy hours, first response time and the conversation funnel for a calendar period in the
 * master's zone; counted by code in SQL.
 */
@Service
class StatsActivityService {

    record WeekdayHours(int weekday, List<Long> appointments) {

        WeekdayHours {
            if (weekday < 1 || weekday > 7) {
                throw new IllegalArgumentException("weekday must be between 1 and 7");
            }
            appointments = List.copyOf(Objects.requireNonNull(appointments, "appointments"));
            if (appointments.size() != 24) {
                throw new IllegalArgumentException("appointments must have 24 hours");
            }
        }
    }

    record ActivityView(
            StatsPeriod period,
            ZoneId zone,
            StatsRange current,
            StatsRange previous,
            List<WeekdayHours> busyHours,
            Long firstResponseSeconds,
            Long previousFirstResponseSeconds,
            StatsFunnelQueries.Funnel funnel) {

        ActivityView {
            Objects.requireNonNull(period, "period");
            Objects.requireNonNull(zone, "zone");
            Objects.requireNonNull(current, "current");
            Objects.requireNonNull(previous, "previous");
            busyHours = List.copyOf(Objects.requireNonNull(busyHours, "busyHours"));
            Objects.requireNonNull(funnel, "funnel");
        }
    }

    private final StatsBusyHoursQueries busyHours;
    private final StatsResponseTimeQueries responseTimes;
    private final StatsFunnelQueries funnels;
    private final SettingsService settings;
    private final Clock clock;

    StatsActivityService(
            StatsBusyHoursQueries busyHours,
            StatsResponseTimeQueries responseTimes,
            StatsFunnelQueries funnels,
            SettingsService settings,
            Clock clock) {
        this.busyHours = Objects.requireNonNull(busyHours, "busyHours");
        this.responseTimes = Objects.requireNonNull(responseTimes, "responseTimes");
        this.funnels = Objects.requireNonNull(funnels, "funnels");
        this.settings = Objects.requireNonNull(settings, "settings");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    /** One snapshot for all queries, so busy hours, response times and the funnel describe the same data. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    ActivityView activity(StatsPeriod period, LocalDate date) {
        Objects.requireNonNull(period, "period");
        ZoneId zone = settings.current().getTimeZone();
        Instant now = clock.instant();
        LocalDate day = date != null ? date : LocalDate.ofInstant(now, zone);
        StatsRange current = period.range(day, zone);
        StatsRange previous = period.previous(day, zone);
        List<WeekdayHours> weekdayHours = fillWeek(busyHours.busyHours(current, zone));
        Long firstResponseSeconds = responseTimes.medianFirstResponseSeconds(current);
        Long previousFirstResponseSeconds = responseTimes.medianFirstResponseSeconds(previous);
        StatsFunnelQueries.Funnel funnel = funnels.funnel(current, now);
        return new ActivityView(
                period,
                zone,
                current,
                previous,
                weekdayHours,
                firstResponseSeconds,
                previousFirstResponseSeconds,
                funnel);
    }

    static List<WeekdayHours> fillWeek(List<StatsBusyHoursQueries.HourCount> cells) {
        Objects.requireNonNull(cells, "cells");
        long[][] grid = new long[7][24];
        for (StatsBusyHoursQueries.HourCount cell : cells) {
            Objects.requireNonNull(cell, "cell");
            if (cell.weekday() < 1 || cell.weekday() > 7 || cell.hour() < 0 || cell.hour() > 23) {
                throw new IllegalArgumentException("hour cell out of range");
            }
            grid[cell.weekday() - 1][cell.hour()] = cell.appointments();
        }
        List<WeekdayHours> rows = new ArrayList<>(7);
        for (int weekday = 1; weekday <= 7; weekday++) {
            rows.add(new WeekdayHours(weekday, Arrays.stream(grid[weekday - 1]).boxed().toList()));
        }
        return List.copyOf(rows);
    }
}
