package com.massagedesk.api.push;

import java.time.LocalTime;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.format.annotation.DateTimeFormat;

/**
 * Morning summary push settings from {@code application.yml}.
 *
 * @param enabled whether the morning summary job is active
 * @param time local time of the master at which the summary becomes due (before 22:00 so the 2-hour
 *     catch-up window stays on the same local day)
 */
@ConfigurationProperties("app.summary")
record DailySummaryProperties(
        Boolean enabled,
        @DateTimeFormat(pattern = "HH:mm") LocalTime time) {

    private static final LocalTime DEFAULT_TIME = LocalTime.of(8, 0);
    private static final LocalTime LATEST_START = LocalTime.of(22, 0);

    DailySummaryProperties {
        if (enabled == null) {
            enabled = true;
        }
        if (time == null) {
            time = DEFAULT_TIME;
        }
        if (!time.isBefore(LATEST_START)) {
            throw new IllegalArgumentException("app.summary.time must be before 22:00");
        }
    }
}
