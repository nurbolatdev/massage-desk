package com.massagedesk.api.push;

import static java.util.concurrent.TimeUnit.SECONDS;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.booking.AppointmentService;
import com.massagedesk.api.booking.AppointmentService.AppointmentView;
import com.massagedesk.api.booking.AppointmentService.RequestKey;
import com.massagedesk.api.booking.AppointmentSource;
import com.massagedesk.api.booking.BookingException;
import com.massagedesk.api.booking.BookingException.Reason;
import com.massagedesk.api.clients.Client;
import com.massagedesk.api.clients.ClientRepository;
import com.massagedesk.api.events.DomainEventRecorded;
import com.massagedesk.api.events.DomainEventType;
import com.massagedesk.api.events.EventActor;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.schedule.MassageService;
import com.massagedesk.api.schedule.MassageServiceRepository;
import com.massagedesk.api.schedule.WorkingHours;
import com.massagedesk.api.schedule.WorkingHoursRepository;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@ExtendWith(OutputCaptureExtension.class)
class AppointmentNotificationsTests {

    private static final String CLIENT_NAME = "Айдар";
    private static final String PHONE = "+998900000601";
    private static final String SERVICE_NAME = "Массаж спины";
    private static final Instant TUE_10 = Instant.parse("2026-11-03T05:00:00Z");
    private static final Instant TUE_11 = Instant.parse("2026-11-03T06:00:00Z");
    private static final Instant TUE_12 = Instant.parse("2026-11-03T07:00:00Z");
    private static final Instant TUE_14 = Instant.parse("2026-11-03T09:00:00Z");

    @Autowired
    private AppointmentService appointments;

    @Autowired
    private ClientRepository clients;

    @Autowired
    private MassageServiceRepository services;

    @Autowired
    private WorkingHoursRepository workingHours;

    @Autowired
    private ApplicationEventPublisher events;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @Autowired
    private JdbcTemplate jdbc;

    @MockitoBean
    private PushSender pushSender;

    private UUID clientId;
    private UUID serviceId;
    private UUID hoursId;

    @BeforeEach
    void setUp() {
        when(pushSender.enabled()).thenReturn(true);
        hoursId = workingHours.saveAndFlush(
                new WorkingHours(DayOfWeek.TUESDAY, LocalTime.of(10, 0), LocalTime.of(16, 0))).getId();
        clientId = clients.saveAndFlush(new Client(PHONE, CLIENT_NAME)).getId();
        serviceId = services.saveAndFlush(
                new MassageService(SERVICE_NAME, 60, new BigDecimal("100000.00"), 1)).getId();
    }

    @AfterEach
    void cleanUp(CapturedOutput output) {
        jdbc.update("""
                delete from events where entity_id in (select id from appointments where client_id = ?)
                """, clientId);
        jdbc.update("""
                delete from idempotency_keys
                where client_id = ?
                   or appointment_id in (select id from appointments where client_id = ?)
                """, clientId, clientId);
        jdbc.update("delete from appointments where client_id = ?", clientId);
        jdbc.update("delete from clients where id = ?", clientId);
        jdbc.update("delete from services where id = ?", serviceId);
        jdbc.update("delete from working_hours where id = ?", hoursId);
        assertNoPersonalDataLogged(output);
    }

    @Test
    void botCreateSendsCreatedNotification() {
        AppointmentView created = appointments.create(
                clientId, serviceId, TUE_10, AppointmentSource.BOT, EventActor.BOT);
        PushMessage expected = AppointmentPushTexts.message(
                DomainEventType.APPOINTMENT_CREATED, appointments.byId(created.id()));

        List<PushMessage> pushes = awaitPushes();

        assertThat(pushes).containsExactly(expected);
        PushMessage push = pushes.getFirst();
        assertThat(push.title()).isEqualTo("Новая запись");
        assertThat(push.body()).isEqualTo("Айдар, вт 3 нояб., 10:00 · Массаж спины");
        assertThat(push.data()).isEqualTo(Map.of(
                "type", "appointment_created",
                "appointmentId", created.id().toString()));
        assertThat(push.channelId()).isEqualTo("appointments");
    }

    @Test
    void clientActorCreateSendsCreatedNotification() {
        AppointmentView created = appointments.create(
                clientId, serviceId, TUE_10, AppointmentSource.BOT, EventActor.CLIENT);
        PushMessage expected = AppointmentPushTexts.message(
                DomainEventType.APPOINTMENT_CREATED, appointments.byId(created.id()));

        assertThat(awaitPushes()).containsExactly(expected);
    }

    @Test
    void botCancelOfMasterCreatedAppointmentSendsOnlyCancelledNotification() {
        AppointmentView created = appointments.create(
                clientId, serviceId, TUE_10, AppointmentSource.MANUAL, EventActor.MASTER);

        appointments.cancel(created.id(), EventActor.BOT);
        PushMessage expected = AppointmentPushTexts.message(
                DomainEventType.APPOINTMENT_CANCELLED, appointments.byId(created.id()));

        List<PushMessage> pushes = awaitPushes();
        assertThat(pushes).containsExactly(expected);
        assertThat(pushes.getFirst().title()).isEqualTo("Отмена");
        assertThat(pushes.getFirst().body())
                .isEqualTo("Айдар, вт 3 нояб., 10:00 — время освободилось");
    }

    @Test
    void botRescheduleOfMasterCreatedAppointmentSendsOnlyRescheduledNotification() {
        AppointmentView created = appointments.create(
                clientId, serviceId, TUE_10, AppointmentSource.MANUAL, EventActor.MASTER);

        appointments.reschedule(created.id(), TUE_12, EventActor.BOT);
        PushMessage expected = AppointmentPushTexts.message(
                DomainEventType.APPOINTMENT_RESCHEDULED, appointments.byId(created.id()));

        List<PushMessage> pushes = awaitPushes();
        assertThat(pushes).containsExactly(expected);
        assertThat(pushes.getFirst().title()).isEqualTo("Перенос");
        assertThat(pushes.getFirst().body())
                .isEqualTo("Айдар → вт 3 нояб., 12:00")
                .endsWith("вт 3 нояб., 12:00");
    }

    @Test
    void masterAdminAndSystemActionsNeverNotify() {
        for (EventActor actor : List.of(EventActor.MASTER, EventActor.ADMIN, EventActor.SYSTEM)) {
            AppointmentView created = appointments.create(
                    clientId, serviceId, TUE_10, AppointmentSource.MANUAL, actor);
            appointments.reschedule(created.id(), TUE_11, actor);
            appointments.cancel(created.id(), actor);
        }

        PushMessage marker = createMarker(TUE_14);

        assertThat(awaitPushes()).containsExactly(marker);
    }

    @Test
    void nonNotifyingEventsInsideCommittedTransactionNeverNotify() {
        AppointmentView existing = appointments.create(
                clientId, serviceId, TUE_10, AppointmentSource.MANUAL, EventActor.MASTER);
        TransactionTemplate template = new TransactionTemplate(transactionManager);

        template.executeWithoutResult(status -> {
            events.publishEvent(new DomainEventRecorded(
                    DomainEventType.APPOINTMENT_NO_SHOW, existing.id(), EventActor.BOT));
            events.publishEvent(new DomainEventRecorded(
                    DomainEventType.CLIENT_CREATED, clientId, EventActor.BOT));
            events.publishEvent(new DomainEventRecorded(
                    DomainEventType.APPOINTMENT_CREATED, null, EventActor.BOT));
        });

        PushMessage marker = createMarker(TUE_14);

        assertThat(awaitPushes()).containsExactly(marker);
    }

    @Test
    void eventPublishedWithoutTransactionIsIgnored() {
        AppointmentView existing = appointments.create(
                clientId, serviceId, TUE_10, AppointmentSource.MANUAL, EventActor.MASTER);

        events.publishEvent(new DomainEventRecorded(
                DomainEventType.APPOINTMENT_CREATED, existing.id(), EventActor.BOT));

        PushMessage marker = createMarker(TUE_14);

        assertThat(awaitPushes()).containsExactly(marker);
    }

    @Test
    void rolledBackBotCreateStoresNothingAndSendsNoNotification() {
        AtomicReference<UUID> rolledBackId = new AtomicReference<>();
        TransactionTemplate template = new TransactionTemplate(transactionManager);

        assertThatThrownBy(() -> template.executeWithoutResult(status -> {
            AppointmentView created = appointments.create(
                    clientId, serviceId, TUE_10, AppointmentSource.BOT, EventActor.BOT);
            rolledBackId.set(created.id());
            throw new IllegalStateException("roll back outer transaction");
        })).isInstanceOf(IllegalStateException.class);

        assertThat(rolledBackId.get()).isNotNull();
        assertThat(jdbc.queryForObject(
                "select count(*) from appointments where id = ?",
                Integer.class,
                rolledBackId.get())).isZero();

        PushMessage marker = createMarker(TUE_14);

        assertThat(awaitPushes()).containsExactly(marker);
    }

    @Test
    void timeTakenConflictThrowsAndSendsOnlyFirstCreateNotification() {
        AppointmentView first = appointments.create(
                clientId, serviceId, TUE_10, AppointmentSource.BOT, EventActor.BOT);
        PushMessage firstExpected = AppointmentPushTexts.message(
                DomainEventType.APPOINTMENT_CREATED, appointments.byId(first.id()));

        assertThatThrownBy(() -> appointments.create(
                clientId, serviceId, TUE_10.plusSeconds(1800), AppointmentSource.BOT, EventActor.BOT))
                .isInstanceOfSatisfying(BookingException.class,
                        e -> assertThat(e.reason()).isEqualTo(Reason.TIME_TAKEN));

        PushMessage marker = createMarker(TUE_14);

        assertThat(awaitPushes(2)).containsExactly(firstExpected, marker);
    }

    @Test
    void idempotentReplayReturnsSameIdAndSendsOnlyOneNotification() {
        RequestKey requestKey = new RequestKey(UUID.randomUUID(), UUID.randomUUID());

        AppointmentView first = appointments.create(
                clientId, serviceId, TUE_10, AppointmentSource.BOT, EventActor.BOT, requestKey);
        AppointmentView replayed = appointments.create(
                clientId, serviceId, TUE_10, AppointmentSource.BOT, EventActor.BOT, requestKey);

        assertThat(replayed.id()).isEqualTo(first.id());
        PushMessage expected = AppointmentPushTexts.message(
                DomainEventType.APPOINTMENT_CREATED, appointments.byId(first.id()));

        PushMessage marker = createMarker(TUE_14);

        assertThat(awaitPushes(2)).containsExactly(expected, marker);
    }

    @Test
    void disabledSenderSkipsQueueingUntilEnabled() {
        when(pushSender.enabled()).thenReturn(false);

        appointments.create(clientId, serviceId, TUE_10, AppointmentSource.BOT, EventActor.BOT);

        verify(pushSender, never()).sendToAllDevices(any());

        when(pushSender.enabled()).thenReturn(true);
        PushMessage marker = createMarker(TUE_14);

        assertThat(awaitPushes()).containsExactly(marker);
    }

    @Test
    void blockedSenderDoesNotDelaySecondBotBookingAndDeliversInOrder() throws InterruptedException {
        CountDownLatch firstStarted = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        CountDownLatch secondFinished = new CountDownLatch(1);
        AtomicBoolean firstCall = new AtomicBoolean(true);

        doAnswer(invocation -> {
            if (firstCall.compareAndSet(true, false)) {
                firstStarted.countDown();
                assertThat(releaseFirst.await(5, SECONDS)).isTrue();
            } else {
                secondFinished.countDown();
            }
            return null;
        }).when(pushSender).sendToAllDevices(any());

        AppointmentView first;
        AppointmentView second;
        PushMessage firstExpected;
        PushMessage secondExpected;
        try {
            first = appointments.create(
                    clientId, serviceId, TUE_10, AppointmentSource.BOT, EventActor.BOT);
            firstExpected = AppointmentPushTexts.message(
                    DomainEventType.APPOINTMENT_CREATED, appointments.byId(first.id()));
            assertThat(firstStarted.await(5, SECONDS)).isTrue();

            second = appointments.create(
                    clientId, serviceId, TUE_12, AppointmentSource.BOT, EventActor.BOT);
            secondExpected = AppointmentPushTexts.message(
                    DomainEventType.APPOINTMENT_CREATED, appointments.byId(second.id()));
            assertThat(jdbc.queryForObject(
                    "select count(*) from appointments where id = ?",
                    Integer.class,
                    second.id())).isEqualTo(1);
            assertThat(releaseFirst.getCount()).isEqualTo(1L);
        } finally {
            releaseFirst.countDown();
        }

        assertThat(secondFinished.await(5, SECONDS)).isTrue();
        assertThat(awaitPushes(2)).containsExactly(firstExpected, secondExpected);
    }

    @Test
    void failingFirstSendStillDeliversSecondNotificationAndLogsNoPersonalData(CapturedOutput output) {
        doThrow(new IllegalStateException(CLIENT_NAME + " " + PHONE + " " + SERVICE_NAME))
                .doNothing()
                .when(pushSender)
                .sendToAllDevices(any());

        AppointmentView first = appointments.create(
                clientId, serviceId, TUE_10, AppointmentSource.BOT, EventActor.BOT);
        AppointmentView second = appointments.create(
                clientId, serviceId, TUE_12, AppointmentSource.BOT, EventActor.BOT);
        PushMessage firstExpected = AppointmentPushTexts.message(
                DomainEventType.APPOINTMENT_CREATED, appointments.byId(first.id()));
        PushMessage secondExpected = AppointmentPushTexts.message(
                DomainEventType.APPOINTMENT_CREATED, appointments.byId(second.id()));

        assertThat(awaitPushes(2)).containsExactly(firstExpected, secondExpected);
        assertThat(output.getOut())
                .contains("push task failed: java.lang.IllegalStateException");
        assertNoPersonalDataLogged(output);
    }

    @Test
    void deletedAppointmentLogsBookingExceptionClassAndMarkerStillArrives(CapturedOutput output)
            throws InterruptedException {
        CountDownLatch firstStarted = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        AtomicBoolean firstCall = new AtomicBoolean(true);

        doAnswer(invocation -> {
            if (firstCall.compareAndSet(true, false)) {
                firstStarted.countDown();
                assertThat(releaseFirst.await(5, SECONDS)).isTrue();
            }
            return null;
        }).when(pushSender).sendToAllDevices(any());

        PushMessage firstExpected;
        PushMessage markerExpected;
        try {
            AppointmentView first = appointments.create(
                    clientId, serviceId, TUE_10, AppointmentSource.BOT, EventActor.BOT);
            firstExpected = AppointmentPushTexts.message(
                    DomainEventType.APPOINTMENT_CREATED, appointments.byId(first.id()));
            assertThat(firstStarted.await(5, SECONDS)).isTrue();

            AppointmentView deleted = appointments.create(
                    clientId, serviceId, TUE_12, AppointmentSource.BOT, EventActor.BOT);
            jdbc.update("delete from events where entity_id = ?", deleted.id());
            jdbc.update("delete from appointments where id = ?", deleted.id());

            markerExpected = createMarker(TUE_14);
        } finally {
            releaseFirst.countDown();
        }

        assertThat(awaitPushes(2)).containsExactly(firstExpected, markerExpected);
        assertThat(output.getOut())
                .contains("push task failed: com.massagedesk.api.booking.BookingException");
        assertNoPersonalDataLogged(output);
    }

    private PushMessage createMarker(Instant start) {
        AppointmentView marker = appointments.create(
                clientId, serviceId, start, AppointmentSource.BOT, EventActor.BOT);
        return AppointmentPushTexts.message(
                DomainEventType.APPOINTMENT_CREATED, appointments.byId(marker.id()));
    }

    private List<PushMessage> awaitPushes() {
        return awaitPushes(1);
    }

    private List<PushMessage> awaitPushes(int minCount) {
        ArgumentCaptor<PushMessage> captor = ArgumentCaptor.forClass(PushMessage.class);
        if (minCount <= 1) {
            verify(pushSender, timeout(5_000).atLeastOnce()).sendToAllDevices(captor.capture());
        } else {
            verify(pushSender, timeout(5_000).atLeast(minCount)).sendToAllDevices(captor.capture());
        }
        return captor.getAllValues();
    }

    private static void assertNoPersonalDataLogged(CapturedOutput output) {
        assertThat(output.getOut())
                .doesNotContain(CLIENT_NAME)
                .doesNotContain(PHONE)
                .doesNotContain(SERVICE_NAME);
    }
}
