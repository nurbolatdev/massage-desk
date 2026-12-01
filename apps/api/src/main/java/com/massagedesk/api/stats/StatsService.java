package com.massagedesk.api.stats;

import com.massagedesk.api.settings.SettingsService;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Dashboard numbers for a calendar period in the master's zone; counted by code in SQL; the
 * previous period is the calendar period before.
 */
@Service
class StatsService {

    record OverviewView(
            StatsPeriod period,
            ZoneId zone,
            StatsRange current,
            StatsRange previous,
            StatsQueries.Totals currentTotals,
            StatsQueries.Totals previousTotals,
            List<StatsQueries.DayCount> days,
            List<StatsQueries.ServiceRevenue> services,
            StatsQueries.RepeatClients repeatClients) {

        OverviewView {
            days = List.copyOf(days);
            services = List.copyOf(services);
        }
    }

    private final StatsQueries queries;
    private final SettingsService settings;
    private final Clock clock;

    StatsService(StatsQueries queries, SettingsService settings, Clock clock) {
        this.queries = Objects.requireNonNull(queries, "queries");
        this.settings = Objects.requireNonNull(settings, "settings");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    /** One snapshot for all queries, so totals, days and services describe the same data. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    OverviewView overview(StatsPeriod period, LocalDate date) {
        Objects.requireNonNull(period, "period");
        ZoneId zone = settings.current().getTimeZone();
        Instant now = clock.instant();
        LocalDate day = date != null ? date : LocalDate.ofInstant(now, zone);
        StatsRange current = period.range(day, zone);
        StatsRange previous = period.previous(day, zone);
        StatsQueries.Totals currentTotals = queries.totals(current, now);
        StatsQueries.Totals previousTotals = queries.totals(previous, now);
        List<StatsQueries.DayCount> days = fillDays(current, queries.dailyCounts(current, zone));
        List<StatsQueries.ServiceRevenue> services = queries.serviceRevenue(current, now);
        StatsQueries.RepeatClients repeatClients = queries.repeatClients(current, now);
        return new OverviewView(
                period, zone, current, previous, currentTotals, previousTotals, days, services, repeatClients);
    }

    static List<StatsQueries.DayCount> fillDays(StatsRange range, List<StatsQueries.DayCount> counted) {
        Objects.requireNonNull(range, "range");
        Objects.requireNonNull(counted, "counted");
        Map<LocalDate, StatsQueries.DayCount> byDay = counted.stream()
                .collect(Collectors.toMap(StatsQueries.DayCount::day, Function.identity()));
        return range.days().stream()
                .map(day -> byDay.getOrDefault(day, new StatsQueries.DayCount(day, 0, 0)))
                .toList();
    }
}
