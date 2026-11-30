package com.massagedesk.api.push;

import com.massagedesk.api.booking.AppointmentService.AppointmentListView;
import com.massagedesk.api.booking.AppointmentService.AppointmentView;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * Russian texts of the morning summary; time in the master's zone; personal data only to the
 * master's own devices.
 */
final class DailySummaryTexts {

    static final String TYPE = "daily_summary";

    private static final DateTimeFormatter TIME_FORMAT =
            DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT);
    private static final Locale RU = Locale.forLanguageTag("ru");

    private DailySummaryTexts() {}

    /**
     * Formats the morning summary push from today's confirmed appointments. The caller passes only
     * today's confirmed appointments; this class formats and does not filter. The count in the
     * title is the number of distinct clients, not of appointments.
     */
    static Optional<PushMessage> message(List<AppointmentListView> today) {
        Objects.requireNonNull(today, "today");
        if (today.isEmpty()) {
            return Optional.empty();
        }
        AppointmentListView first = null;
        for (AppointmentListView view : today) {
            Objects.requireNonNull(view, "view");
            AppointmentView appointment = Objects.requireNonNull(view.appointment(), "appointment");
            if (first == null
                    || appointment.period().start().isBefore(first.appointment().period().start())) {
                first = view;
            }
        }
        AppointmentView firstAppointment = first.appointment();
        String time =
                TIME_FORMAT.format(
                        firstAppointment.period().start().atZone(firstAppointment.zone()));
        int clientCount =
                (int) today.stream().map(view -> view.appointment().clientId()).distinct().count();
        String title = "Сегодня " + clients(clientCount);
        String body =
                "Первый в "
                        + time
                        + " — "
                        + AppointmentPushTexts.name(first)
                        + ", "
                        + lowerFirst(first.serviceName());
        return Optional.of(
                new PushMessage(
                        title, body, Map.of("type", TYPE), AppointmentPushTexts.CHANNEL));
    }

    static String clients(int n) {
        if (n < 1) {
            throw new IllegalArgumentException("n must be at least 1");
        }
        int mod100 = n % 100;
        int mod10 = n % 10;
        String form;
        if (mod10 == 1 && mod100 != 11) {
            form = "клиент";
        } else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
            form = "клиента";
        } else {
            form = "клиентов";
        }
        return n + " " + form;
    }

    private static String lowerFirst(String serviceName) {
        String stripped = Objects.requireNonNull(serviceName, "serviceName").strip();
        if (stripped.length() >= 2
                && Character.isUpperCase(stripped.charAt(0))
                && Character.isLowerCase(stripped.charAt(1))) {
            return stripped.substring(0, 1).toLowerCase(RU) + stripped.substring(1);
        }
        return stripped;
    }
}
