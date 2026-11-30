package com.massagedesk.api.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.massagedesk.api.booking.AppointmentService;
import com.massagedesk.api.booking.AppointmentService.AppointmentListView;
import com.massagedesk.api.booking.AppointmentService.AppointmentView;
import com.massagedesk.api.booking.AppointmentSource;
import com.massagedesk.api.booking.AppointmentStatus;
import com.massagedesk.api.push.DailySummaryJob.Outcome;
import com.massagedesk.api.schedule.TimeRange;
import com.massagedesk.api.settings.Settings;
import com.massagedesk.api.settings.SettingsService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

@ExtendWith(OutputCaptureExtension.class)
class DailySummaryJobUnitTests {

    private static final Instant TUE_08_00 = Instant.parse("2026-11-03T03:00:00Z");
    private static final ZoneId TASHKENT = ZoneId.of("Asia/Tashkent");

    @Test
    void disabledPropertyReturnsDisabledWithoutTouchingSettingsOrStore() {
        SettingsService settings = mock(SettingsService.class);
        AppointmentService appointments = mock(AppointmentService.class);
        DailySummaryStore store = mock(DailySummaryStore.class);
        PushSender sender = mock(PushSender.class);
        PushQueue queue = mock(PushQueue.class);
        PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
        DailySummaryJob job =
                new DailySummaryJob(
                        settings,
                        appointments,
                        store,
                        sender,
                        queue,
                        new DailySummaryProperties(false, LocalTime.of(8, 0)),
                        Clock.fixed(TUE_08_00, ZoneOffset.UTC),
                        txManager);

        assertThat(job.sendIfDue(TUE_08_00)).isEqualTo(Outcome.DISABLED);

        verifyNoInteractions(settings, appointments, store, sender, queue, txManager);
    }

    @Test
    void tickSwallowsRuntimeExceptionAndLogsOnlyExceptionClassName(CapturedOutput output) {
        SettingsService settings = mock(SettingsService.class);
        AppointmentService appointments = mock(AppointmentService.class);
        DailySummaryStore store = mock(DailySummaryStore.class);
        PushSender sender = mock(PushSender.class);
        PushQueue queue = mock(PushQueue.class);
        PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
        when(sender.enabled()).thenReturn(true);
        when(settings.current())
                .thenThrow(new IllegalStateException("Айгуль +998900000611 Массаж спины"));
        DailySummaryJob job =
                new DailySummaryJob(
                        settings,
                        appointments,
                        store,
                        sender,
                        queue,
                        new DailySummaryProperties(true, LocalTime.of(8, 0)),
                        Clock.fixed(TUE_08_00, ZoneOffset.UTC),
                        txManager);

        job.tick();

        assertThat(output.getOut())
                .contains("daily summary failed: java.lang.IllegalStateException")
                .doesNotContain("Айгуль")
                .doesNotContain("+998900000611")
                .doesNotContain("Массаж спины");
        verifyNoInteractions(store, queue);
    }

    @Test
    void ignoresAppointmentsStartingBeforeDayStartOrNotConfirmed() {
        SettingsService settings = mock(SettingsService.class);
        AppointmentService appointments = mock(AppointmentService.class);
        DailySummaryStore store = mock(DailySummaryStore.class);
        PushSender sender = mock(PushSender.class);
        PushQueue queue = mock(PushQueue.class);
        PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
        Settings settingsRow = mock(Settings.class);
        when(settingsRow.getTimeZone()).thenReturn(TASHKENT);
        when(settings.current()).thenReturn(settingsRow);
        when(sender.enabled()).thenReturn(true);
        when(txManager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        LocalDate day = LocalDate.of(2026, 11, 3);
        when(store.claim(day, TUE_08_00)).thenReturn(true);
        Instant yesterdayLate = Instant.parse("2026-11-02T18:30:00Z"); // 23:30 Mon in Tashkent
        Instant todayMorning = Instant.parse("2026-11-03T05:00:00Z");
        when(appointments.between(day, day))
                .thenReturn(
                        List.of(
                                view(yesterdayLate, AppointmentStatus.CONFIRMED),
                                view(todayMorning, AppointmentStatus.DONE),
                                view(todayMorning, AppointmentStatus.NO_SHOW)));
        DailySummaryJob job =
                new DailySummaryJob(
                        settings,
                        appointments,
                        store,
                        sender,
                        queue,
                        new DailySummaryProperties(true, LocalTime.of(8, 0)),
                        Clock.fixed(TUE_08_00, ZoneOffset.UTC),
                        txManager);

        assertThat(job.sendIfDue(TUE_08_00)).isEqualTo(Outcome.NO_APPOINTMENTS);

        verify(queue, never()).submit(any());
    }

    @Test
    void tickIsRegisteredAsScheduledWithOneMinuteFixedDelay() throws NoSuchMethodException {
        Scheduled scheduled = DailySummaryJob.class.getMethod("tick").getAnnotation(Scheduled.class);

        assertThat(scheduled).isNotNull();
        assertThat(scheduled.fixedDelay()).isEqualTo(1);
        assertThat(scheduled.initialDelay()).isEqualTo(1);
        assertThat(scheduled.timeUnit()).isEqualTo(TimeUnit.MINUTES);
    }

    @Test
    void usesConfiguredSummaryTimeNotAHardCodedOne() {
        SettingsService settings = mock(SettingsService.class);
        AppointmentService appointments = mock(AppointmentService.class);
        DailySummaryStore store = mock(DailySummaryStore.class);
        PushSender sender = mock(PushSender.class);
        PushQueue queue = mock(PushQueue.class);
        PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
        Settings settingsRow = mock(Settings.class);
        when(settingsRow.getTimeZone()).thenReturn(TASHKENT);
        when(settings.current()).thenReturn(settingsRow);
        when(sender.enabled()).thenReturn(true);
        when(txManager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        DailySummaryJob job =
                new DailySummaryJob(
                        settings,
                        appointments,
                        store,
                        sender,
                        queue,
                        new DailySummaryProperties(true, LocalTime.of(7, 30)),
                        Clock.fixed(TUE_08_00, ZoneOffset.UTC),
                        txManager);
        LocalDate day = LocalDate.of(2026, 11, 3);
        Instant at0729 = Instant.parse("2026-11-03T02:29:00Z");
        Instant at0730 = Instant.parse("2026-11-03T02:30:00Z");

        assertThat(job.sendIfDue(at0729)).isEqualTo(Outcome.NOT_DUE);
        verify(store, never()).claim(any(), any());

        assertThat(job.sendIfDue(at0730)).isEqualTo(Outcome.ALREADY_HANDLED);
        verify(store).claim(day, at0730);
    }

    @Test
    void includesAppointmentJustAfterLocalMidnight() {
        SettingsService settings = mock(SettingsService.class);
        AppointmentService appointments = mock(AppointmentService.class);
        DailySummaryStore store = mock(DailySummaryStore.class);
        PushSender sender = mock(PushSender.class);
        PushQueue queue = mock(PushQueue.class);
        PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
        Settings settingsRow = mock(Settings.class);
        when(settingsRow.getTimeZone()).thenReturn(TASHKENT);
        when(settings.current()).thenReturn(settingsRow);
        when(sender.enabled()).thenReturn(true);
        when(txManager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        LocalDate day = LocalDate.of(2026, 11, 3);
        when(store.claim(day, TUE_08_00)).thenReturn(true);
        Instant halfPastMidnightLocal = Instant.parse("2026-11-02T19:30:00Z"); // 00:30 Tue
        when(appointments.between(day, day))
                .thenReturn(List.of(view(halfPastMidnightLocal, AppointmentStatus.CONFIRMED)));
        DailySummaryJob job =
                new DailySummaryJob(
                        settings,
                        appointments,
                        store,
                        sender,
                        queue,
                        new DailySummaryProperties(true, LocalTime.of(8, 0)),
                        Clock.fixed(TUE_08_00, ZoneOffset.UTC),
                        txManager);

        assertThat(job.sendIfDue(TUE_08_00)).isEqualTo(Outcome.SENT);

        verify(queue).submit(any());
    }

    private static AppointmentListView view(Instant start, AppointmentStatus status) {
        AppointmentView appointment =
                new AppointmentView(
                        UUID.fromString("11111111-2222-3333-4444-555555555555"),
                        UUID.fromString("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"),
                        UUID.fromString("99999999-8888-7777-6666-555555555555"),
                        new TimeRange(start, start.plus(Duration.ofMinutes(60))),
                        status,
                        AppointmentSource.MANUAL,
                        TASHKENT);
        return new AppointmentListView(appointment, "Айгуль", "+998900000611", "Массаж спины");
    }
}
