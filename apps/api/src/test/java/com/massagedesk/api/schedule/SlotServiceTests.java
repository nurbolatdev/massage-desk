package com.massagedesk.api.schedule;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.booking.Appointment;
import com.massagedesk.api.booking.AppointmentRepository;
import com.massagedesk.api.booking.AppointmentSource;
import com.massagedesk.api.clients.Client;
import com.massagedesk.api.clients.ClientRepository;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@Transactional
class SlotServiceTests {

    @Autowired
    private SlotService slotService;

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

    private MassageService classic;

    @BeforeEach
    void setUp() {
        jdbc.update("delete from working_hours");
        classic = services.saveAndFlush(new MassageService("Classic", 60, new BigDecimal("100000.00"), 1));
    }

    private void block(DayOfWeek day, int fromHour, int toHour) {
        workingHours.saveAndFlush(new WorkingHours(day, LocalTime.of(fromHour, 0), LocalTime.of(toHour, 0)));
    }

    private static TimeRange range(String start, String end) {
        return new TimeRange(Instant.parse(start), Instant.parse(end));
    }

    @Test
    void combinesBreaksTimeOffAndConfirmedAppointments() {
        block(DayOfWeek.TUESDAY, 10, 12);
        block(DayOfWeek.TUESDAY, 13, 16);
        Client client = clients.saveAndFlush(new Client("+998900000301", "Test client"));
        appointments.saveAndFlush(new Appointment(client, classic,
                range("2026-11-03T08:00:00Z", "2026-11-03T09:00:00Z"), AppointmentSource.MANUAL));
        timeOff.saveAndFlush(new TimeOff(range("2026-11-03T10:00:00Z", "2026-11-03T10:30:00Z"), "errand"));

        var result = slotService.freeStarts(classic.getId(), LocalDate.parse("2026-11-03")).orElseThrow();

        // 11:30 does not fit before 12:00; 12:00-13:00 is the break; 13:00 and 13:30 overlap the appointment;
        // 14:30 and 15:00 overlap the time off; 15:30 does not fit before 16:00
        assertThat(result.starts()).containsExactly(
                Instant.parse("2026-11-03T05:00:00Z"),
                Instant.parse("2026-11-03T05:30:00Z"),
                Instant.parse("2026-11-03T06:00:00Z"),
                Instant.parse("2026-11-03T09:00:00Z"));
    }

    @Test
    void hidesStartsBeforeNow() {
        block(DayOfWeek.MONDAY, 10, 12);

        var result = slotService.freeStarts(classic.getId(), LocalDate.parse("2026-11-02")).orElseThrow();

        assertThat(result.starts()).containsExactly(
                Instant.parse("2026-11-02T05:30:00Z"),
                Instant.parse("2026-11-02T06:00:00Z"));
    }

    @Test
    void fitsScheduleChecksHoursTimeOffAndNow() {
        block(DayOfWeek.TUESDAY, 10, 16);
        block(DayOfWeek.MONDAY, 9, 12);
        timeOff.saveAndFlush(new TimeOff(range("2026-11-03T09:00:00Z", "2026-11-03T10:00:00Z"), "errand")); // 14:00-15:00

        assertThat(slotService.fitsSchedule(range("2026-11-03T05:00:00Z", "2026-11-03T06:00:00Z"))).isTrue();
        assertThat(slotService.fitsSchedule(range("2026-11-03T08:30:00Z", "2026-11-03T09:30:00Z"))).isFalse();
        assertThat(slotService.fitsSchedule(range("2026-11-03T10:30:00Z", "2026-11-03T11:30:00Z"))).isFalse();
        assertThat(slotService.fitsSchedule(range("2026-11-03T04:30:00Z", "2026-11-03T05:30:00Z"))).isFalse();
        assertThat(slotService.fitsSchedule(range("2026-11-02T05:00:00Z", "2026-11-02T06:00:00Z"))).isFalse(); // 10:00, before now
        assertThat(slotService.fitsSchedule(range("2026-11-02T05:15:00Z", "2026-11-02T06:15:00Z"))).isTrue();
    }

    @Test
    void ignoresAppointments() {
        block(DayOfWeek.TUESDAY, 10, 16);
        Client client = clients.saveAndFlush(new Client("+998900000302", "Test client"));
        TimeRange period = range("2026-11-03T05:00:00Z", "2026-11-03T06:00:00Z");
        appointments.saveAndFlush(new Appointment(client, classic, period, AppointmentSource.MANUAL));

        assertThat(slotService.fitsSchedule(period)).isTrue();
    }

    @Test
    void emptyForUnknownOrInactiveService() {
        MassageService inactive = new MassageService("Old", 45, new BigDecimal("1.00"), 0);
        inactive.deactivate();
        services.saveAndFlush(inactive);
        Client client = clients.saveAndFlush(new Client("+998900000310", "Test client"));
        Appointment onActive = appointments.saveAndFlush(new Appointment(
                client, classic, range("2026-11-03T05:00:00Z", "2026-11-03T06:00:00Z"), AppointmentSource.MANUAL));
        Appointment cancelledOnInactive = new Appointment(
                client, inactive, range("2026-11-03T06:00:00Z", "2026-11-03T06:45:00Z"), AppointmentSource.MANUAL);
        cancelledOnInactive.cancel();
        appointments.saveAndFlush(cancelledOnInactive);
        LocalDate day = LocalDate.parse("2026-11-03");

        assertThat(slotService.freeStarts(UUID.randomUUID(), day)).isEmpty();
        assertThat(slotService.freeStarts(UUID.randomUUID(), day, onActive.getId())).isEmpty();
        assertThat(slotService.freeStarts(inactive.getId(), day)).isEmpty();
        assertThat(slotService.freeStarts(inactive.getId(), day, onActive.getId())).isEmpty();
        assertThat(slotService.freeStarts(inactive.getId(), day, cancelledOnInactive.getId())).isEmpty();
        assertThat(slotService.freeStarts(inactive.getId(), day, UUID.randomUUID())).isEmpty();
        LocalDate until = day.plusDays(3);
        assertThat(slotService.freeTime(UUID.randomUUID(), day, until, null)).isEmpty();
        assertThat(slotService.freeTime(UUID.randomUUID(), day, until, onActive.getId())).isEmpty();
        assertThat(slotService.freeTime(inactive.getId(), day, until, null)).isEmpty();
        assertThat(slotService.freeTime(inactive.getId(), day, until, onActive.getId())).isEmpty();
    }

    @Test
    void rangeGivesTheSameStartsAsEachSingleDay() {
        block(DayOfWeek.TUESDAY, 10, 12);
        block(DayOfWeek.WEDNESDAY, 10, 12);
        Client client = clients.saveAndFlush(new Client("+998900000318", "Test client"));
        Appointment booked = appointments.saveAndFlush(new Appointment(
                client, classic, range("2026-11-03T05:00:00Z", "2026-11-03T06:00:00Z"), AppointmentSource.MANUAL));
        appointments.saveAndFlush(new Appointment(
                client, classic, range("2026-11-03T06:00:00Z", "2026-11-03T07:00:00Z"), AppointmentSource.MANUAL));
        timeOff.saveAndFlush(new TimeOff(range("2026-11-04T05:00:00Z", "2026-11-04T06:00:00Z"), "errand"));
        LocalDate monday = LocalDate.parse("2026-11-02");
        LocalDate tuesday = monday.plusDays(1);
        LocalDate wednesday = monday.plusDays(2);

        var freeTime = slotService.freeTime(classic.getId(), monday, monday.plusDays(3), booked.getId())
                .orElseThrow();

        assertThat(freeTime.day(monday).starts()).isEmpty();
        assertThat(freeTime.day(tuesday).starts()).containsExactly(Instant.parse("2026-11-03T05:00:00Z"));
        assertThat(freeTime.day(wednesday).starts()).containsExactly(Instant.parse("2026-11-04T06:00:00Z"));
        for (LocalDate day : List.of(monday, tuesday, wednesday)) {
            assertThat(freeTime.day(day).duration()).isEqualTo(Duration.ofMinutes(60));
            assertThat(freeTime.day(day).starts()).isEqualTo(
                    slotService.freeStarts(classic.getId(), day, booked.getId()).orElseThrow().starts());
        }
    }

    @Test
    void rangeAcrossDaylightSavingChangeUsesEachDayOffset() {
        jdbc.update("update settings set time_zone = ?", "America/New_York");
        block(DayOfWeek.SATURDAY, 10, 11);
        block(DayOfWeek.SUNDAY, 10, 11);
        block(DayOfWeek.MONDAY, 10, 11);
        LocalDate saturday = LocalDate.parse("2027-03-13");

        var freeTime = slotService.freeTime(classic.getId(), saturday, saturday.plusDays(3), null)
                .orElseThrow();

        assertThat(freeTime.day(saturday).starts()).containsExactly(Instant.parse("2027-03-13T15:00:00Z"));
        assertThat(freeTime.day(saturday.plusDays(1)).starts())
                .containsExactly(Instant.parse("2027-03-14T14:00:00Z"));
        assertThat(freeTime.day(saturday.plusDays(2)).starts())
                .containsExactly(Instant.parse("2027-03-15T14:00:00Z"));
    }

    @Test
    void rangeRejectsEmptyRangeAndDaysOutsideIt() {
        LocalDate day = LocalDate.parse("2026-11-03");

        assertThatIllegalArgumentException()
                .isThrownBy(() -> slotService.freeTime(classic.getId(), day, day, null));

        var freeTime = slotService.freeTime(classic.getId(), day, day.plusDays(2), null).orElseThrow();

        assertThatIllegalArgumentException().isThrownBy(() -> freeTime.day(day.plusDays(2)));
        assertThatIllegalArgumentException().isThrownBy(() -> freeTime.day(day.minusDays(1)));
    }

    @Test
    void confirmedAppointmentOnInactiveServiceGetsFreeStarts() {
        block(DayOfWeek.TUESDAY, 10, 12);
        Client client = clients.saveAndFlush(new Client("+998900000317", "Test client"));
        Appointment booked = appointments.saveAndFlush(new Appointment(
                client, classic, range("2026-11-03T05:00:00Z", "2026-11-03T05:30:00Z"), AppointmentSource.MANUAL));
        classic.deactivate();
        services.saveAndFlush(classic);

        var result = slotService.freeStarts(
                classic.getId(), LocalDate.parse("2026-11-03"), booked.getId()).orElseThrow();

        assertThat(result.duration()).isEqualTo(Duration.ofMinutes(30));
        assertThat(result.starts()).containsExactly(
                Instant.parse("2026-11-03T05:00:00Z"),
                Instant.parse("2026-11-03T05:30:00Z"),
                Instant.parse("2026-11-03T06:00:00Z"),
                Instant.parse("2026-11-03T06:30:00Z"));
    }

    @Test
    void excludedAppointmentDoesNotBlockItsOwnTime() {
        block(DayOfWeek.TUESDAY, 10, 12);
        Client client = clients.saveAndFlush(new Client("+998900000311", "Test client"));
        Appointment booked = appointments.saveAndFlush(new Appointment(
                client, classic, range("2026-11-03T05:00:00Z", "2026-11-03T06:00:00Z"), AppointmentSource.MANUAL));
        LocalDate day = LocalDate.parse("2026-11-03");

        var withExcluded = slotService.freeStarts(classic.getId(), day, booked.getId()).orElseThrow();
        var withoutExcluded = slotService.freeStarts(classic.getId(), day, null).orElseThrow();

        assertThat(withExcluded.duration()).isEqualTo(Duration.ofMinutes(60));
        assertThat(withExcluded.starts()).containsExactly(
                Instant.parse("2026-11-03T05:00:00Z"),
                Instant.parse("2026-11-03T05:30:00Z"),
                Instant.parse("2026-11-03T06:00:00Z"));
        assertThat(withoutExcluded.starts()).containsExactly(Instant.parse("2026-11-03T06:00:00Z"));
    }

    @Test
    void excludedAppointmentKeepsItsBookedLength() {
        block(DayOfWeek.TUESDAY, 10, 12);
        Client client = clients.saveAndFlush(new Client("+998900000312", "Test client"));
        Appointment shortBooking = appointments.saveAndFlush(new Appointment(
                client, classic, range("2026-11-03T05:00:00Z", "2026-11-03T05:30:00Z"), AppointmentSource.MANUAL));

        var result = slotService.freeStarts(
                classic.getId(), LocalDate.parse("2026-11-03"), shortBooking.getId()).orElseThrow();

        assertThat(result.duration()).isEqualTo(Duration.ofMinutes(30));
        assertThat(result.starts()).containsExactly(
                Instant.parse("2026-11-03T05:00:00Z"),
                Instant.parse("2026-11-03T05:30:00Z"),
                Instant.parse("2026-11-03T06:00:00Z"),
                Instant.parse("2026-11-03T06:30:00Z"));
    }

    @Test
    void otherAppointmentsStillBlock() {
        block(DayOfWeek.TUESDAY, 10, 13);
        Client client = clients.saveAndFlush(new Client("+998900000313", "Test client"));
        Appointment first = appointments.saveAndFlush(new Appointment(
                client, classic, range("2026-11-03T05:00:00Z", "2026-11-03T06:00:00Z"), AppointmentSource.MANUAL));
        appointments.saveAndFlush(new Appointment(
                client, classic, range("2026-11-03T06:00:00Z", "2026-11-03T07:00:00Z"), AppointmentSource.MANUAL));

        var result = slotService.freeStarts(
                classic.getId(), LocalDate.parse("2026-11-03"), first.getId()).orElseThrow();

        assertThat(result.starts()).containsExactly(
                Instant.parse("2026-11-03T05:00:00Z"),
                Instant.parse("2026-11-03T07:00:00Z"));
    }

    @Test
    void excludedAppointmentOnAnotherDayGivesItsLength() {
        block(DayOfWeek.TUESDAY, 10, 12);
        Client client = clients.saveAndFlush(new Client("+998900000315", "Test client"));
        Appointment onMonday = appointments.saveAndFlush(new Appointment(
                client, classic, range("2026-11-02T08:00:00Z", "2026-11-02T08:30:00Z"), AppointmentSource.MANUAL));

        var result = slotService.freeStarts(
                classic.getId(), LocalDate.parse("2026-11-03"), onMonday.getId()).orElseThrow();

        assertThat(result.duration()).isEqualTo(Duration.ofMinutes(30));
        assertThat(result.starts()).containsExactly(
                Instant.parse("2026-11-03T05:00:00Z"),
                Instant.parse("2026-11-03T05:30:00Z"),
                Instant.parse("2026-11-03T06:00:00Z"),
                Instant.parse("2026-11-03T06:30:00Z"));
    }

    @Test
    void excludedAppointmentOfAnotherServiceGivesItsLength() {
        block(DayOfWeek.TUESDAY, 10, 12);
        MassageService other = services.saveAndFlush(new MassageService("Other", 45, new BigDecimal("1.00"), 2));
        Client client = clients.saveAndFlush(new Client("+998900000316", "Test client"));
        Appointment booked = appointments.saveAndFlush(new Appointment(
                client, other, range("2026-11-03T05:00:00Z", "2026-11-03T06:30:00Z"), AppointmentSource.MANUAL));

        var result = slotService.freeStarts(
                classic.getId(), LocalDate.parse("2026-11-03"), booked.getId()).orElseThrow();

        assertThat(result.duration()).isEqualTo(Duration.ofMinutes(90));
        assertThat(result.starts()).containsExactly(
                Instant.parse("2026-11-03T05:00:00Z"),
                Instant.parse("2026-11-03T05:30:00Z"));
    }

    @Test
    void unknownOrNotConfirmedAppointmentIsIgnored() {
        block(DayOfWeek.TUESDAY, 10, 12);
        Client client = clients.saveAndFlush(new Client("+998900000314", "Test client"));
        appointments.saveAndFlush(new Appointment(
                client, classic, range("2026-11-03T05:00:00Z", "2026-11-03T06:00:00Z"), AppointmentSource.MANUAL));
        Appointment cancelled = new Appointment(
                client, classic, range("2026-11-03T06:00:00Z", "2026-11-03T06:30:00Z"), AppointmentSource.MANUAL);
        cancelled.cancel();
        appointments.saveAndFlush(cancelled);
        LocalDate day = LocalDate.parse("2026-11-03");

        var unknown = slotService.freeStarts(classic.getId(), day, UUID.randomUUID()).orElseThrow();
        var notConfirmed = slotService.freeStarts(classic.getId(), day, cancelled.getId()).orElseThrow();

        assertThat(unknown.duration()).isEqualTo(Duration.ofMinutes(60));
        assertThat(unknown.starts()).containsExactly(Instant.parse("2026-11-03T06:00:00Z"));
        assertThat(notConfirmed.duration()).isEqualTo(Duration.ofMinutes(60));
        assertThat(notConfirmed.starts()).containsExactly(Instant.parse("2026-11-03T06:00:00Z"));
    }
}
