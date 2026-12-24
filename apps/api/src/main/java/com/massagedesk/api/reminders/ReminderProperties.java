package com.massagedesk.api.reminders;

import com.massagedesk.api.messaging.OutboundMessage;
import java.time.LocalTime;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.format.annotation.DateTimeFormat;

/**
 * Visit reminder settings from {@code application.yml}.
 *
 * @param language language code of the approved templates
 * @param dayBefore the reminder on the day before the visit
 * @param sameDay the reminder on the day of the visit
 */
@ConfigurationProperties("app.reminders")
record ReminderProperties(String language, Reminder dayBefore, Reminder sameDay) {

    ReminderProperties {
        if (dayBefore == null || sameDay == null) {
            throw new IllegalArgumentException("app.reminders.day-before and same-day are required");
        }
        // the template type checks both values; the placeholder name checks the language while reminders are off
        new OutboundMessage.Template("language_check", language, List.of());
        for (Reminder reminder : List.of(dayBefore, sameDay)) {
            if (reminder.enabled()) {
                new OutboundMessage.Template(reminder.template(), language, List.of());
            }
        }
    }

    Reminder of(ReminderKind kind) {
        return switch (kind) {
            case DAY_BEFORE -> dayBefore;
            case SAME_DAY -> sameDay;
        };
    }

    /**
     * One kind of reminder.
     *
     * @param template name of the approved template; empty turns this reminder off
     * @param time local time of the master at which the reminder becomes due (before 22:00 so the
     *     2-hour catch-up window stays on the same local day)
     */
    record Reminder(String template, @DateTimeFormat(pattern = "HH:mm") LocalTime time) {

        private static final LocalTime LATEST_START = LocalTime.of(22, 0);

        Reminder {
            if (template == null || template.isBlank()) {
                template = "";
            }
            if (time == null || !time.isBefore(LATEST_START)) {
                throw new IllegalArgumentException("reminder time is required and must be before 22:00");
            }
        }

        boolean enabled() {
            return !template.isEmpty();
        }
    }
}
