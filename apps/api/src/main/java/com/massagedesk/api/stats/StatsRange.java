package com.massagedesk.api.stats;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Objects;

/**
 * Local days {@code from..to} inclusive, and the same span as the UTC interval {@code [start, end)}.
 */
record StatsRange(LocalDate from, LocalDate to, Instant start, Instant end) {

    static StatsRange of(LocalDate from, LocalDate to, ZoneId zone) {
        Objects.requireNonNull(from, "from");
        Objects.requireNonNull(to, "to");
        Objects.requireNonNull(zone, "zone");
        if (from.isAfter(to)) {
            throw new IllegalArgumentException("from must not be after to");
        }
        return new StatsRange(
                from,
                to,
                from.atStartOfDay(zone).toInstant(),
                to.plusDays(1).atStartOfDay(zone).toInstant());
    }

    List<LocalDate> days() {
        return from.datesUntil(to.plusDays(1)).toList();
    }
}
