package com.massagedesk.api.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.massagedesk.api.booking.AppointmentService.AppointmentListView;
import com.massagedesk.api.booking.AppointmentService.AppointmentView;
import com.massagedesk.api.booking.AppointmentSource;
import com.massagedesk.api.booking.AppointmentStatus;
import com.massagedesk.api.schedule.TimeRange;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class DailySummaryTextsTests {

    private static final ZoneId TASHKENT = ZoneId.of("Asia/Tashkent");
    private static final UUID APPOINTMENT_ID =
            UUID.fromString("11111111-2222-3333-4444-555555555555");
    private static final UUID CLIENT_ID =
            UUID.fromString("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
    private static final UUID OTHER_CLIENT_ID =
            UUID.fromString("bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee");
    private static final UUID SERVICE_ID =
            UUID.fromString("99999999-8888-7777-6666-555555555555");

    @Test
    void buildsSummaryMessageMatchingMockupFromOutOfOrderAppointments() {
        List<AppointmentListView> today =
                List.of(
                        view(Instant.parse("2026-11-03T08:00:00Z"), "Айдар", "Общий массаж"),
                        view(Instant.parse("2026-11-03T06:00:00Z"), "Гульнара", "Массаж шеи"),
                        view(Instant.parse("2026-11-03T05:00:00Z"), "Айгуль", "Массаж спины"),
                        view(Instant.parse("2026-11-03T11:00:00Z"), "Тимур", "Спортивный массаж"),
                        view(Instant.parse("2026-11-03T09:30:00Z"), "Дильноза", "Массаж лица"));

        PushMessage message = DailySummaryTexts.message(today).orElseThrow();

        assertThat(message.title()).isEqualTo("Сегодня 5 клиентов");
        assertThat(message.body()).isEqualTo("Первый в 10:00 — Айгуль, массаж спины");
        assertThat(message.data()).containsExactlyEntriesOf(Map.of("type", "daily_summary"));
        assertThat(message.channelId()).isEqualTo("appointments");
    }

    @Test
    void countsDistinctClientsNotAppointments() {
        List<AppointmentListView> today =
                List.of(
                        view(CLIENT_ID, Instant.parse("2026-11-03T05:00:00Z"), "Айгуль", "Массаж спины"),
                        view(CLIENT_ID, Instant.parse("2026-11-03T07:00:00Z"), "Айгуль", "Массаж шеи"),
                        view(
                                OTHER_CLIENT_ID,
                                Instant.parse("2026-11-03T09:00:00Z"),
                                "Айдар",
                                "Массаж лица"));

        PushMessage message = DailySummaryTexts.message(today).orElseThrow();

        assertThat(message.title()).isEqualTo("Сегодня 2 клиента");
        assertThat(message.body()).isEqualTo("Первый в 10:00 — Айгуль, массаж спины");
    }

    @Test
    void formatsTimeWithLeadingZero() {
        AppointmentListView early =
                view(Instant.parse("2026-11-03T04:05:00Z"), "Айгуль", "Массаж спины");

        PushMessage message = DailySummaryTexts.message(List.of(early)).orElseThrow();

        assertThat(message.title()).isEqualTo("Сегодня 1 клиент");
        assertThat(message.body()).isEqualTo("Первый в 09:05 — Айгуль, массаж спины");
    }

    @Test
    void fallsBackToPhoneWhenClientNameIsNullOrBlankAndTrimsName() {
        Instant start = Instant.parse("2026-11-03T05:00:00Z");

        PushMessage withNullName =
                DailySummaryTexts.message(List.of(view(start, null, "Массаж спины"))).orElseThrow();
        assertThat(withNullName.body()).isEqualTo("Первый в 10:00 — +998900000000, массаж спины");

        PushMessage withBlankName =
                DailySummaryTexts.message(List.of(view(start, "   ", "Массаж спины"))).orElseThrow();
        assertThat(withBlankName.body()).isEqualTo("Первый в 10:00 — +998900000000, массаж спины");

        PushMessage withPaddedName =
                DailySummaryTexts.message(List.of(view(start, "  Айгуль ", "Массаж спины")))
                        .orElseThrow();
        assertThat(withPaddedName.body()).isEqualTo("Первый в 10:00 — Айгуль, массаж спины");
    }

    @Test
    void lowerCasesFirstLetterOfRegularServiceNameAndPreservesAbbreviations() {
        Instant start = Instant.parse("2026-11-03T05:00:00Z");

        PushMessage abbreviation =
                DailySummaryTexts.message(List.of(view(start, "Айгуль", "LPG-массаж")))
                        .orElseThrow();
        assertThat(abbreviation.body()).isEqualTo("Первый в 10:00 — Айгуль, LPG-массаж");

        PushMessage alreadyLower =
                DailySummaryTexts.message(List.of(view(start, "Айгуль", "массаж"))).orElseThrow();
        assertThat(alreadyLower.body()).isEqualTo("Первый в 10:00 — Айгуль, массаж");

        PushMessage regular =
                DailySummaryTexts.message(List.of(view(start, "Айгуль", "  Массаж спины  ")))
                        .orElseThrow();
        assertThat(regular.body()).isEqualTo("Первый в 10:00 — Айгуль, массаж спины");
    }

    @ParameterizedTest
    @CsvSource({
        "1, 1 клиент",
        "2, 2 клиента",
        "4, 4 клиента",
        "5, 5 клиентов",
        "11, 11 клиентов",
        "12, 12 клиентов",
        "14, 14 клиентов",
        "21, 21 клиент",
        "22, 22 клиента",
        "25, 25 клиентов",
        "101, 101 клиент",
        "111, 111 клиентов"
    })
    void formatsClientCountWithRussianPlural(int count, String expected) {
        assertThat(DailySummaryTexts.clients(count)).isEqualTo(expected);
    }

    @ParameterizedTest
    @ValueSource(ints = {0, -1, -10})
    void rejectsNonPositiveClientCount(int badCount) {
        assertThatThrownBy(() -> DailySummaryTexts.clients(badCount))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void returnsEmptyForEmptyListAndRejectsNull() {
        assertThat(DailySummaryTexts.message(List.of())).isEmpty();
        assertThatThrownBy(() -> DailySummaryTexts.message(null))
                .isInstanceOf(NullPointerException.class);
    }

    private static AppointmentListView view(
            Instant start, @Nullable String clientName, String serviceName) {
        return view(UUID.randomUUID(), start, clientName, serviceName);
    }

    private static AppointmentListView view(
            UUID clientId, Instant start, @Nullable String clientName, String serviceName) {
        AppointmentView appointment =
                new AppointmentView(
                        APPOINTMENT_ID,
                        clientId,
                        SERVICE_ID,
                        new TimeRange(start, start.plus(Duration.ofMinutes(60))),
                        AppointmentStatus.CONFIRMED,
                        AppointmentSource.BOT,
                        TASHKENT);
        return new AppointmentListView(appointment, clientName, "+998900000000", serviceName);
    }
}
