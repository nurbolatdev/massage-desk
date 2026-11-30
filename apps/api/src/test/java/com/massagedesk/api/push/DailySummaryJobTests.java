package com.massagedesk.api.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.booking.AppointmentService;
import com.massagedesk.api.booking.AppointmentService.AppointmentView;
import com.massagedesk.api.booking.AppointmentSource;
import com.massagedesk.api.clients.Client;
import com.massagedesk.api.clients.ClientRepository;
import com.massagedesk.api.events.EventActor;
import com.massagedesk.api.push.DailySummaryJob.Outcome;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.schedule.MassageService;
import com.massagedesk.api.schedule.MassageServiceRepository;
import com.massagedesk.api.schedule.WorkingHours;
import com.massagedesk.api.schedule.WorkingHoursRepository;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@ExtendWith(OutputCaptureExtension.class)
class DailySummaryJobTests {

    private static final String AIGUL_NAME = "Айгуль";
    private static final String AIGUL_PHONE = "+998900000611";
    private static final String SECOND_NAME = "Айдар";
    private static final String SECOND_PHONE = "+998900000612";
    private static final String SERVICE_NAME = "Массаж спины";

    private static final LocalDate MON = LocalDate.of(2026, 11, 2);
    private static final LocalDate TUE = LocalDate.of(2026, 11, 3);
    private static final LocalDate WED = LocalDate.of(2026, 11, 4);

    private static final Instant TUE_07_59 = Instant.parse("2026-11-03T02:59:00Z");
    private static final Instant TUE_08_00 = Instant.parse("2026-11-03T03:00:00Z");
    private static final Instant TUE_08_01 = Instant.parse("2026-11-03T03:01:00Z");
    private static final Instant TUE_08_30 = Instant.parse("2026-11-03T03:30:00Z");
    private static final Instant TUE_09_59 = Instant.parse("2026-11-03T04:59:00Z");
    private static final Instant TUE_10_00 = Instant.parse("2026-11-03T05:00:00Z");

    private static final Instant TUE_09 = Instant.parse("2026-11-03T04:00:00Z");
    private static final Instant TUE_10 = Instant.parse("2026-11-03T05:00:00Z");
    private static final Instant TUE_11 = Instant.parse("2026-11-03T06:00:00Z");
    private static final Instant TUE_12 = Instant.parse("2026-11-03T07:00:00Z");
    private static final Instant TUE_14 = Instant.parse("2026-11-03T09:00:00Z");
    private static final Instant TUE_15 = Instant.parse("2026-11-03T10:00:00Z");
    private static final Instant WED_10 = Instant.parse("2026-11-04T05:00:00Z");

    @Autowired
    private DailySummaryJob job;

    @Autowired
    private AppointmentService appointments;

    @Autowired
    private ClientRepository clients;

    @Autowired
    private MassageServiceRepository services;

    @Autowired
    private WorkingHoursRepository workingHours;

    @Autowired
    private JdbcTemplate jdbc;

    @MockitoBean
    private PushSender pushSender;

    private UUID aigulId;
    private UUID secondClientId;
    private final List<UUID> extraClientIds = new ArrayList<>();
    private UUID serviceId;
    private UUID tuesdayHoursId;
    private UUID wednesdayHoursId;

    @BeforeEach
    void setUp() {
        deleteTestDays();
        when(pushSender.enabled()).thenReturn(true);
        tuesdayHoursId =
                workingHours
                        .saveAndFlush(
                                new WorkingHours(
                                        DayOfWeek.TUESDAY,
                                        LocalTime.of(8, 0),
                                        LocalTime.of(18, 0)))
                        .getId();
        wednesdayHoursId =
                workingHours
                        .saveAndFlush(
                                new WorkingHours(
                                        DayOfWeek.WEDNESDAY,
                                        LocalTime.of(8, 0),
                                        LocalTime.of(18, 0)))
                        .getId();
        aigulId = clients.saveAndFlush(new Client(AIGUL_PHONE, AIGUL_NAME)).getId();
        secondClientId = clients.saveAndFlush(new Client(SECOND_PHONE, SECOND_NAME)).getId();
        serviceId =
                services.saveAndFlush(
                                new MassageService(
                                        SERVICE_NAME, 60, new BigDecimal("100000.00"), 1))
                        .getId();
    }

    @AfterEach
    void cleanUp(CapturedOutput output) {
        deleteTestDays();
        for (UUID extraId : extraClientIds) {
            jdbc.update(
                    "delete from events where entity_id in (select id from appointments where client_id = ?)",
                    extraId);
            jdbc.update(
                    "delete from idempotency_keys where client_id = ? or appointment_id in (select id from appointments where client_id = ?)",
                    extraId,
                    extraId);
            jdbc.update("delete from appointments where client_id = ?", extraId);
            jdbc.update("delete from clients where id = ?", extraId);
        }
        extraClientIds.clear();
        jdbc.update(
                """
                delete from events
                where entity_id in (select id from appointments where client_id in (?, ?))
                """,
                aigulId,
                secondClientId);
        jdbc.update(
                """
                delete from idempotency_keys
                where client_id in (?, ?)
                   or appointment_id in (select id from appointments where client_id in (?, ?))
                """,
                aigulId,
                secondClientId,
                aigulId,
                secondClientId);
        jdbc.update(
                "delete from appointments where client_id in (?, ?)", aigulId, secondClientId);
        jdbc.update("delete from clients where id in (?, ?)", aigulId, secondClientId);
        jdbc.update("delete from services where id = ?", serviceId);
        jdbc.update(
                "delete from working_hours where id in (?, ?)",
                tuesdayHoursId,
                wednesdayHoursId);
        assertNoPersonalDataLogged(output);
    }

    @Test
    void sendsSummaryForConfirmedAppointmentsOnDayAndSkipsSecondCall() {
        AppointmentView cancelled =
                appointments.create(
                        secondClientId,
                        serviceId,
                        TUE_09,
                        AppointmentSource.MANUAL,
                        EventActor.MASTER);
        appointments.cancel(cancelled.id(), EventActor.MASTER);
        appointments.create(
                secondClientId, serviceId, TUE_12, AppointmentSource.MANUAL, EventActor.MASTER);
        appointments.create(
                aigulId, serviceId, TUE_10, AppointmentSource.MANUAL, EventActor.MASTER);
        appointments.create(
                secondClientId, serviceId, WED_10, AppointmentSource.MANUAL, EventActor.MASTER);

        assertThat(job.sendIfDue(TUE_08_00)).isEqualTo(Outcome.SENT);

        ArgumentCaptor<PushMessage> captor = ArgumentCaptor.forClass(PushMessage.class);
        verify(pushSender, timeout(5_000)).sendToAllDevices(captor.capture());
        PushMessage push = captor.getValue();
        assertThat(push.title()).isEqualTo("Сегодня 2 клиента");
        assertThat(push.body()).isEqualTo("Первый в 10:00 — Айгуль, массаж спины");
        assertThat(push.data()).isEqualTo(Map.of("type", "daily_summary"));
        assertThat(push.channelId()).isEqualTo("appointments");
        assertThat(sentAtOf(TUE)).isEqualTo(TUE_08_00);

        assertThat(job.sendIfDue(TUE_08_01)).isEqualTo(Outcome.ALREADY_HANDLED);
        assertThat(sentAtOf(TUE)).isEqualTo(TUE_08_00);
        verify(pushSender).sendToAllDevices(any());
    }

    @Test
    void sendsFiveClientsSummaryMatchingMockup() {
        appointments.create(
                aigulId, serviceId, TUE_10, AppointmentSource.MANUAL, EventActor.MASTER);
        appointments.create(
                secondClientId, serviceId, TUE_11, AppointmentSource.MANUAL, EventActor.MASTER);
        appointments.create(
                extraClient("+998900000613"),
                serviceId,
                TUE_12,
                AppointmentSource.MANUAL,
                EventActor.MASTER);
        appointments.create(
                extraClient("+998900000614"),
                serviceId,
                TUE_14,
                AppointmentSource.MANUAL,
                EventActor.MASTER);
        appointments.create(
                extraClient("+998900000615"),
                serviceId,
                TUE_15,
                AppointmentSource.MANUAL,
                EventActor.MASTER);

        assertThat(job.sendIfDue(TUE_08_00)).isEqualTo(Outcome.SENT);

        ArgumentCaptor<PushMessage> captor = ArgumentCaptor.forClass(PushMessage.class);
        verify(pushSender, timeout(5_000)).sendToAllDevices(captor.capture());
        PushMessage push = captor.getValue();
        assertThat(push.title()).isEqualTo("Сегодня 5 клиентов");
        assertThat(push.body()).isEqualTo("Первый в 10:00 — Айгуль, массаж спины");
        assertThat(push.data()).isEqualTo(Map.of("type", "daily_summary"));
        assertThat(push.channelId()).isEqualTo("appointments");
    }

    @Test
    void countsDistinctClientsWhenOneClientHasSeveralAppointments() {
        appointments.create(
                aigulId, serviceId, TUE_10, AppointmentSource.MANUAL, EventActor.MASTER);
        appointments.create(
                aigulId, serviceId, TUE_12, AppointmentSource.MANUAL, EventActor.MASTER);
        appointments.create(
                secondClientId, serviceId, TUE_14, AppointmentSource.MANUAL, EventActor.MASTER);

        assertThat(job.sendIfDue(TUE_08_00)).isEqualTo(Outcome.SENT);

        ArgumentCaptor<PushMessage> captor = ArgumentCaptor.forClass(PushMessage.class);
        verify(pushSender, timeout(5_000)).sendToAllDevices(captor.capture());
        assertThat(captor.getValue().title()).isEqualTo("Сегодня 2 клиента");
        assertThat(captor.getValue().body()).isEqualTo("Первый в 10:00 — Айгуль, массаж спины");
    }

    @Test
    void respectsTwoHourCatchUpWindow() {
        appointments.create(
                aigulId, serviceId, TUE_10, AppointmentSource.MANUAL, EventActor.MASTER);

        assertThat(job.sendIfDue(TUE_07_59)).isEqualTo(Outcome.NOT_DUE);
        assertThat(rowCount(TUE)).isZero();

        assertThat(job.sendIfDue(TUE_10_00)).isEqualTo(Outcome.NOT_DUE);
        assertThat(rowCount(TUE)).isZero();
        verify(pushSender, never()).sendToAllDevices(any());

        assertThat(job.sendIfDue(TUE_09_59)).isEqualTo(Outcome.SENT);
        assertThat(sentAtOf(TUE)).isEqualTo(TUE_09_59);

        ArgumentCaptor<PushMessage> captor = ArgumentCaptor.forClass(PushMessage.class);
        verify(pushSender, timeout(5_000)).sendToAllDevices(captor.capture());
        assertThat(captor.getValue().title()).isEqualTo("Сегодня 1 клиент");
        assertThat(captor.getValue().body()).isEqualTo("Первый в 10:00 — Айгуль, массаж спины");
    }

    @Test
    void claimsDayWithNoConfirmedAppointmentsAndDoesNotSendWhenBookedLater() {
        AppointmentView cancelled =
                appointments.create(
                        aigulId, serviceId, TUE_09, AppointmentSource.MANUAL, EventActor.MASTER);
        appointments.cancel(cancelled.id(), EventActor.MASTER);

        assertThat(job.sendIfDue(TUE_08_00)).isEqualTo(Outcome.NO_APPOINTMENTS);
        assertThat(sentAtOf(TUE)).isEqualTo(TUE_08_00);
        verify(pushSender, never()).sendToAllDevices(any());

        appointments.create(
                aigulId, serviceId, TUE_11, AppointmentSource.MANUAL, EventActor.MASTER);

        assertThat(job.sendIfDue(TUE_08_30)).isEqualTo(Outcome.ALREADY_HANDLED);
        assertThat(sentAtOf(TUE)).isEqualTo(TUE_08_00);
        verify(pushSender, never()).sendToAllDevices(any());
    }

    @Test
    void disabledSenderReturnsDisabledWithoutWritingRow() {
        when(pushSender.enabled()).thenReturn(false);
        appointments.create(
                aigulId, serviceId, TUE_10, AppointmentSource.MANUAL, EventActor.MASTER);

        assertThat(job.sendIfDue(TUE_08_00)).isEqualTo(Outcome.DISABLED);
        assertThat(rowCount(TUE)).isZero();
        verify(pushSender, never()).sendToAllDevices(any());
    }

    @Test
    void tickWithFixedClockOutsideWindowChangesNothing() {
        job.tick();

        assertThat(rowCount(MON)).isZero();
        verify(pushSender, never()).sendToAllDevices(any());
    }

    private UUID extraClient(String phone) {
        UUID id = clients.saveAndFlush(new Client(phone, "Клиент " + phone)).getId();
        extraClientIds.add(id);
        return id;
    }

    private void deleteTestDays() {
        jdbc.update("delete from daily_summaries where day in (?, ?, ?)", MON, TUE, WED);
    }

    private int rowCount(LocalDate day) {
        Integer count =
                jdbc.queryForObject(
                        "select count(*) from daily_summaries where day = ?",
                        Integer.class,
                        day);
        return count == null ? 0 : count;
    }

    private Instant sentAtOf(LocalDate day) {
        OffsetDateTime value =
                jdbc.queryForObject(
                        "select sent_at from daily_summaries where day = ?",
                        OffsetDateTime.class,
                        day);
        return value == null ? null : value.toInstant();
    }

    private static void assertNoPersonalDataLogged(CapturedOutput output) {
        assertThat(output.getOut())
                .doesNotContain(AIGUL_NAME)
                .doesNotContain(AIGUL_PHONE)
                .doesNotContain(SECOND_NAME)
                .doesNotContain(SECOND_PHONE)
                .doesNotContain(SERVICE_NAME)
                .doesNotContain("массаж спины");
    }
}
