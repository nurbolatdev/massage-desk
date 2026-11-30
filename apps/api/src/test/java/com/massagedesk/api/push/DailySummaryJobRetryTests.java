package com.massagedesk.api.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.booking.AppointmentService;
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
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** A failed read of the day must roll the claim back so the next tick retries. */
@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
class DailySummaryJobRetryTests {

    private static final String PHONE = "+998900000621";
    private static final LocalDate TUE = LocalDate.of(2026, 11, 3);
    private static final Instant TUE_08_00 = Instant.parse("2026-11-03T03:00:00Z");
    private static final Instant TUE_08_01 = Instant.parse("2026-11-03T03:01:00Z");
    private static final Instant TUE_10 = Instant.parse("2026-11-03T05:00:00Z");

    @Autowired
    private DailySummaryJob job;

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

    @MockitoSpyBean
    private AppointmentService appointments;

    private UUID clientId;
    private UUID serviceId;
    private UUID hoursId;

    @BeforeEach
    void setUp() {
        jdbc.update("delete from daily_summaries where day = ?", TUE);
        when(pushSender.enabled()).thenReturn(true);
        hoursId =
                workingHours
                        .saveAndFlush(
                                new WorkingHours(
                                        DayOfWeek.TUESDAY,
                                        LocalTime.of(8, 0),
                                        LocalTime.of(18, 0)))
                        .getId();
        clientId = clients.saveAndFlush(new Client(PHONE, "Айгуль")).getId();
        serviceId =
                services.saveAndFlush(
                                new MassageService(
                                        "Массаж спины", 60, new BigDecimal("100000.00"), 1))
                        .getId();
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("delete from daily_summaries where day = ?", TUE);
        jdbc.update(
                "delete from events where entity_id in (select id from appointments where client_id = ?)",
                clientId);
        jdbc.update(
                "delete from idempotency_keys where client_id = ? or appointment_id in (select id from appointments where client_id = ?)",
                clientId,
                clientId);
        jdbc.update("delete from appointments where client_id = ?", clientId);
        jdbc.update("delete from clients where id = ?", clientId);
        jdbc.update("delete from services where id = ?", serviceId);
        jdbc.update("delete from working_hours where id = ?", hoursId);
    }

    @Test
    void failedReadRollsBackTheClaimAndNextTickRetries() {
        appointments.create(
                clientId, serviceId, TUE_10, AppointmentSource.MANUAL, EventActor.MASTER);
        doThrow(new IllegalStateException("read failed"))
                .doCallRealMethod()
                .when(appointments)
                .between(any(), any());

        assertThatThrownBy(() -> job.sendIfDue(TUE_08_00))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("read failed");

        assertThat(rowCount()).isZero();
        verify(pushSender, never()).sendToAllDevices(any());

        assertThat(job.sendIfDue(TUE_08_01)).isEqualTo(Outcome.SENT);
        assertThat(rowCount()).isEqualTo(1);
        ArgumentCaptor<PushMessage> captor = ArgumentCaptor.forClass(PushMessage.class);
        verify(pushSender, timeout(5_000)).sendToAllDevices(captor.capture());
        assertThat(captor.getValue().title()).isEqualTo("Сегодня 1 клиент");
    }

    private int rowCount() {
        Integer count =
                jdbc.queryForObject(
                        "select count(*) from daily_summaries where day = ?", Integer.class, TUE);
        return count == null ? 0 : count;
    }
}
