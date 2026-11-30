package com.massagedesk.api.push;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Objects;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Records the local days for which the morning summary was handled. Claims the day before sending
 * so only the caller that gets {@code true} may send; atomic across instances.
 */
@Repository
class DailySummaryStore {

    private final JdbcClient jdbc;

    DailySummaryStore(JdbcClient jdbc) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
    }

    /**
     * Claims the day; only the caller that gets {@code true} may send; atomic across instances.
     */
    boolean claim(LocalDate day, Instant sentAt) {
        Objects.requireNonNull(day, "day");
        Objects.requireNonNull(sentAt, "sentAt");
        return jdbc.sql("""
                insert into daily_summaries (day, sent_at)
                values (:day, :sentAt)
                on conflict (day) do nothing""")
                .param("day", day)
                .param("sentAt", sentAt.atOffset(ZoneOffset.UTC))
                .update() == 1;
    }
}
