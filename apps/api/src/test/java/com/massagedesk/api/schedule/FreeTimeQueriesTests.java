package com.massagedesk.api.schedule;

import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.StatementCounter;
import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.booking.Appointment;
import com.massagedesk.api.booking.AppointmentRepository;
import com.massagedesk.api.booking.AppointmentSource;
import com.massagedesk.api.clients.Client;
import com.massagedesk.api.clients.ClientRepository;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

// not @Transactional: a test transaction would answer lookups from the persistence context
@SpringBootTest(properties = StatementCounter.PROPERTY)
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
class FreeTimeQueriesTests {

    private static final LocalDate DAY = LocalDate.parse("2026-11-03");

    @Autowired
    private SlotService slots;

    @Autowired
    private MassageServiceRepository services;

    @Autowired
    private WorkingHoursRepository workingHours;

    @Autowired
    private TimeOffRepository timeOff;

    @Autowired
    private AppointmentRepository appointments;

    @Autowired
    private ClientRepository clients;

    @Autowired
    private JdbcTemplate jdbc;

    private final List<UUID> hoursIds = new ArrayList<>();
    private UUID serviceId;
    private UUID clientId;
    private UUID appointmentId;
    private UUID timeOffId;

    @BeforeEach
    void setUp() {
        MassageService service = services.saveAndFlush(
                new MassageService("Query count", 60, new BigDecimal("100000.00"), 1));
        serviceId = service.getId();
        for (DayOfWeek weekday : DayOfWeek.values()) {
            hoursIds.add(workingHours.saveAndFlush(
                    new WorkingHours(weekday, LocalTime.of(10, 0), LocalTime.of(16, 0))).getId());
        }
        Client client = clients.saveAndFlush(new Client("+998900000319", "Query count client"));
        clientId = client.getId();
        appointmentId = appointments.saveAndFlush(new Appointment(client, service,
                new TimeRange(Instant.parse("2026-11-03T05:00:00Z"), Instant.parse("2026-11-03T06:00:00Z")),
                AppointmentSource.MANUAL)).getId();
        timeOffId = timeOff.saveAndFlush(new TimeOff(
                new TimeRange(Instant.parse("2026-11-04T05:00:00Z"), Instant.parse("2026-11-04T06:00:00Z")),
                "errand")).getId();
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("delete from appointments where id = ?", appointmentId);
        jdbc.update("delete from time_off where id = ?", timeOffId);
        jdbc.update("delete from clients where id = ?", clientId);
        hoursIds.forEach(id -> jdbc.update("delete from working_hours where id = ?", id));
        jdbc.update("delete from services where id = ?", serviceId);
    }

    private int readDays(int days, UUID excludeAppointmentId) {
        return StatementCounter.count(() -> {
            FreeTime freeTime = slots.freeTime(serviceId, DAY, DAY.plusDays(days), excludeAppointmentId)
                    .orElseThrow();
            for (int i = 0; i < days; i++) {
                freeTime.day(DAY.plusDays(i));
            }
        });
    }

    @Test
    void oneDayAndThirtyDaysReadTheSameStatements() {
        int one = readDays(1, null);
        int thirty = readDays(30, null);

        assertThat(one).isPositive().isLessThanOrEqualTo(5);
        assertThat(thirty).isEqualTo(one);
    }

    @Test
    void movingAnAppointmentReadsTheSameStatementsForOneDayAndThirtyDays() {
        int one = readDays(1, appointmentId);
        int thirty = readDays(30, appointmentId);

        assertThat(one).isPositive().isLessThanOrEqualTo(6);
        assertThat(thirty).isEqualTo(one);
    }

    @Test
    void freeStartsReadsAsMuchAsFreeTimeOfOneDay() {
        int freeStarts = StatementCounter.count(() -> slots.freeStarts(serviceId, DAY).orElseThrow());

        assertThat(freeStarts).isEqualTo(readDays(1, null));
    }
}
