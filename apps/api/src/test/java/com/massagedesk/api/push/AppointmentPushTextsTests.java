package com.massagedesk.api.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.massagedesk.api.booking.AppointmentService.AppointmentListView;
import com.massagedesk.api.booking.AppointmentService.AppointmentView;
import com.massagedesk.api.booking.AppointmentSource;
import com.massagedesk.api.booking.AppointmentStatus;
import com.massagedesk.api.events.DomainEventType;
import com.massagedesk.api.schedule.TimeRange;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;

class AppointmentPushTextsTests {

    private static final ZoneId TASHKENT = ZoneId.of("Asia/Tashkent");
    private static final UUID APPOINTMENT_ID =
            UUID.fromString("11111111-2222-3333-4444-555555555555");
    private static final UUID CLIENT_ID =
            UUID.fromString("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
    private static final UUID SERVICE_ID =
            UUID.fromString("99999999-8888-7777-6666-555555555555");

    @Test
    void buildsCreatedMessageMatchingMockup() {
        AppointmentListView view =
                view(Instant.parse("2026-11-05T10:00:00Z"), "Айдар", "Массаж спины");

        PushMessage message =
                AppointmentPushTexts.message(DomainEventType.APPOINTMENT_CREATED, view);

        assertThat(message.title()).isEqualTo("Новая запись");
        assertThat(message.body()).isEqualTo("Айдар, чт 5 нояб., 15:00 · Массаж спины");
        assertThat(message.data())
                .containsExactlyInAnyOrderEntriesOf(
                        Map.of(
                                "type", "appointment_created",
                                "appointmentId", APPOINTMENT_ID.toString()));
        assertThat(message.channelId()).isEqualTo("appointments");
    }

    @Test
    void buildsCancelledMessageMatchingMockup() {
        AppointmentListView view =
                view(Instant.parse("2026-11-05T10:00:00Z"), "Айдар", "Массаж спины");

        PushMessage message =
                AppointmentPushTexts.message(DomainEventType.APPOINTMENT_CANCELLED, view);

        assertThat(message.title()).isEqualTo("Отмена");
        assertThat(message.body()).isEqualTo("Айдар, чт 5 нояб., 15:00 — время освободилось");
        assertThat(message.data())
                .containsExactlyInAnyOrderEntriesOf(
                        Map.of(
                                "type", "appointment_cancelled",
                                "appointmentId", APPOINTMENT_ID.toString()));
        assertThat(message.channelId()).isEqualTo("appointments");
    }

    @Test
    void buildsRescheduledMessageMatchingMockup() {
        AppointmentListView view =
                view(Instant.parse("2026-11-06T06:00:00Z"), "Айдар", "Массаж спины");

        PushMessage message =
                AppointmentPushTexts.message(DomainEventType.APPOINTMENT_RESCHEDULED, view);

        assertThat(message.title()).isEqualTo("Перенос");
        assertThat(message.body()).isEqualTo("Айдар → пт 6 нояб., 11:00");
        assertThat(message.data())
                .containsExactlyInAnyOrderEntriesOf(
                        Map.of(
                                "type", "appointment_rescheduled",
                                "appointmentId", APPOINTMENT_ID.toString()));
        assertThat(message.channelId()).isEqualTo("appointments");
    }

    @Test
    void formatsWhenAcrossZonesMonthsAndDaysOfWeek() {
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-11-05T20:00:00Z"), TASHKENT))
                .isEqualTo("пт 6 нояб., 01:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-11-05T20:00:00Z"), ZoneOffset.UTC))
                .isEqualTo("чт 5 нояб., 20:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-05-01T04:05:00Z"), TASHKENT))
                .isEqualTo("пт 1 мая, 09:05");

        assertThat(AppointmentPushTexts.when(Instant.parse("2026-01-15T05:00:00Z"), TASHKENT))
                .isEqualTo("чт 15 янв., 10:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-02-15T05:00:00Z"), TASHKENT))
                .isEqualTo("вс 15 февр., 10:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-03-15T05:00:00Z"), TASHKENT))
                .isEqualTo("вс 15 мар., 10:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-09-15T05:00:00Z"), TASHKENT))
                .isEqualTo("вт 15 сент., 10:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-12-15T05:00:00Z"), TASHKENT))
                .isEqualTo("вт 15 дек., 10:00");

        assertThat(AppointmentPushTexts.when(Instant.parse("2026-11-02T05:00:00Z"), TASHKENT))
                .isEqualTo("пн 2 нояб., 10:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-11-03T05:00:00Z"), TASHKENT))
                .isEqualTo("вт 3 нояб., 10:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-11-04T05:00:00Z"), TASHKENT))
                .isEqualTo("ср 4 нояб., 10:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-11-05T05:00:00Z"), TASHKENT))
                .isEqualTo("чт 5 нояб., 10:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-11-06T05:00:00Z"), TASHKENT))
                .isEqualTo("пт 6 нояб., 10:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-11-07T05:00:00Z"), TASHKENT))
                .isEqualTo("сб 7 нояб., 10:00");
        assertThat(AppointmentPushTexts.when(Instant.parse("2026-11-08T05:00:00Z"), TASHKENT))
                .isEqualTo("вс 8 нояб., 10:00");
    }

    @Test
    void fallsBackToPhoneWhenClientNameIsNullOrBlankAndTrimsName() {
        Instant start = Instant.parse("2026-11-05T10:00:00Z");

        PushMessage withNullName =
                AppointmentPushTexts.message(
                        DomainEventType.APPOINTMENT_CREATED, view(start, null, "Массаж спины"));
        assertThat(withNullName.body())
                .isEqualTo("+998900000000, чт 5 нояб., 15:00 · Массаж спины");

        PushMessage withBlankName =
                AppointmentPushTexts.message(
                        DomainEventType.APPOINTMENT_CREATED, view(start, "  ", "Массаж спины"));
        assertThat(withBlankName.body())
                .isEqualTo("+998900000000, чт 5 нояб., 15:00 · Массаж спины");

        PushMessage withPaddedName =
                AppointmentPushTexts.message(
                        DomainEventType.APPOINTMENT_CREATED, view(start, "  Айдар ", "Массаж спины"));
        assertThat(withPaddedName.body()).isEqualTo("Айдар, чт 5 нояб., 15:00 · Массаж спины");
    }

    @Test
    void rejectsUnsupportedEventTypesAndNullArguments() {
        AppointmentListView view =
                view(Instant.parse("2026-11-05T10:00:00Z"), "Айдар", "Массаж спины");

        assertThatThrownBy(() -> AppointmentPushTexts.message(DomainEventType.APPOINTMENT_NO_SHOW, view))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("no notification for APPOINTMENT_NO_SHOW");
        assertThatThrownBy(() -> AppointmentPushTexts.message(DomainEventType.CLIENT_CREATED, view))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("no notification for CLIENT_CREATED");

        assertThatThrownBy(() -> AppointmentPushTexts.message(null, view))
                .isInstanceOf(NullPointerException.class);
        assertThatThrownBy(() -> AppointmentPushTexts.message(DomainEventType.APPOINTMENT_CREATED, null))
                .isInstanceOf(NullPointerException.class);
        assertThatThrownBy(() -> AppointmentPushTexts.when(null, TASHKENT))
                .isInstanceOf(NullPointerException.class);
        assertThatThrownBy(() -> AppointmentPushTexts.when(Instant.parse("2026-11-05T10:00:00Z"), null))
                .isInstanceOf(NullPointerException.class);
    }

    private static AppointmentListView view(
            Instant start, @Nullable String clientName, String serviceName) {
        AppointmentView appointment =
                new AppointmentView(
                        APPOINTMENT_ID,
                        CLIENT_ID,
                        SERVICE_ID,
                        new TimeRange(start, start.plus(Duration.ofMinutes(60))),
                        AppointmentStatus.CONFIRMED,
                        AppointmentSource.BOT,
                        TASHKENT);
        return new AppointmentListView(appointment, clientName, "+998900000000", serviceName);
    }
}
