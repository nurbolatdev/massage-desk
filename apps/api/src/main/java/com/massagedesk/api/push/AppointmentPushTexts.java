package com.massagedesk.api.push;

import com.massagedesk.api.booking.AppointmentService.AppointmentListView;
import com.massagedesk.api.booking.AppointmentService.AppointmentView;
import com.massagedesk.api.events.DomainEventType;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * Builds the Russian texts of push notifications for the master's devices. Dates and times are
 * formatted in the master's time zone; no personal data leaves the system except to the master's
 * own registered devices.
 */
final class AppointmentPushTexts {

    static final String CHANNEL = "appointments";
    static final String CREATED_TITLE = "Новая запись";
    static final String CANCELLED_TITLE = "Отмена";
    static final String RESCHEDULED_TITLE = "Перенос";

    private static final String[] DAYS_OF_WEEK = {"пн", "вт", "ср", "чт", "пт", "сб", "вс"};

    private static final String[] MONTHS = {
        "янв.", "февр.", "мар.", "апр.", "мая", "июн.",
        "июл.", "авг.", "сент.", "окт.", "нояб.", "дек."
    };

    private static final DateTimeFormatter TIME_FORMAT =
            DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT);

    private AppointmentPushTexts() {}

    static PushMessage message(DomainEventType type, AppointmentListView view) {
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(view, "view");
        AppointmentView appointment = Objects.requireNonNull(view.appointment(), "appointment");
        String name = name(view);
        String when = when(appointment.period().start(), appointment.zone());
        String title;
        String body;
        switch (type) {
            case APPOINTMENT_CREATED -> {
                title = CREATED_TITLE;
                body = name + ", " + when + " · " + view.serviceName();
            }
            case APPOINTMENT_CANCELLED -> {
                title = CANCELLED_TITLE;
                body = name + ", " + when + " — время освободилось";
            }
            case APPOINTMENT_RESCHEDULED -> {
                title = RESCHEDULED_TITLE;
                body = name + " → " + when;
            }
            default -> throw new IllegalArgumentException("no notification for " + type);
        }
        Map<String, String> data = Map.of(
                "type", type.name().toLowerCase(Locale.ROOT),
                "appointmentId", appointment.id().toString());
        return new PushMessage(title, body, data, CHANNEL);
    }

    static String when(Instant start, ZoneId zone) {
        Objects.requireNonNull(start, "start");
        Objects.requireNonNull(zone, "zone");
        ZonedDateTime zoned = start.atZone(zone);
        String dayOfWeek = DAYS_OF_WEEK[zoned.getDayOfWeek().getValue() - 1];
        String month = MONTHS[zoned.getMonthValue() - 1];
        return dayOfWeek + " " + zoned.getDayOfMonth() + " " + month + ", " + TIME_FORMAT.format(zoned);
    }

    private static String name(AppointmentListView view) {
        String clientName = view.clientName();
        if (clientName != null && !clientName.isBlank()) {
            return clientName.trim();
        }
        return view.clientPhone();
    }
}
