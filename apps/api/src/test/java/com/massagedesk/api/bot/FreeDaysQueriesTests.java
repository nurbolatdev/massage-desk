package com.massagedesk.api.bot;

import static com.massagedesk.api.bot.BotConversations.cleanUp;
import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.StatementCounter;
import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.booking.AppointmentService;
import com.massagedesk.api.booking.AppointmentSource;
import com.massagedesk.api.bot.BotReplies.Upcoming;
import com.massagedesk.api.clients.Client;
import com.massagedesk.api.clients.ClientRepository;
import com.massagedesk.api.events.EventActor;
import com.massagedesk.api.messaging.OutboundMessage;
import com.massagedesk.api.messaging.OutboundMessage.ListMenu;
import com.massagedesk.api.messaging.OutboundMessage.Row;
import com.massagedesk.api.messaging.OutboundMessage.Text;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.schedule.MassageService;
import com.massagedesk.api.schedule.MassageServiceRepository;
import com.massagedesk.api.schedule.WorkingHours;
import com.massagedesk.api.schedule.WorkingHoursRepository;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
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
class FreeDaysQueriesTests {

    private static final Instant START = Instant.parse("2026-11-03T05:00:00Z");

    @Autowired private BotLists lists;
    @Autowired private AppointmentChanges changes;
    @Autowired private AppointmentService appointments;
    @Autowired private MassageServiceRepository serviceRepository;
    @Autowired private WorkingHoursRepository workingHoursRepository;
    @Autowired private ClientRepository clients;
    @Autowired private JdbcTemplate jdbc;

    private final List<UUID> hoursIds = new ArrayList<>();
    private UUID serviceId;

    @BeforeEach
    void setUp() {
        cleanUp(jdbc);
        for (DayOfWeek weekday : DayOfWeek.values()) {
            hoursIds.add(workingHoursRepository
                    .saveAndFlush(new WorkingHours(weekday, LocalTime.of(10, 0), LocalTime.of(16, 0)))
                    .getId());
        }
        serviceId = serviceRepository
                .saveAndFlush(new MassageService("Query count", 60, new BigDecimal("100000.00"), 1))
                .getId();
    }

    @AfterEach
    void tearDown() {
        cleanUp(jdbc);
        jdbc.update("delete from services where id = ?", serviceId);
        removeHours();
    }

    private void removeHours() {
        hoursIds.forEach(id -> jdbc.update("delete from working_hours where id = ?", id));
    }

    private record Counted(Turn turn, int statements) {
    }

    private static Counted counted(Supplier<Turn> action) {
        List<Turn> turns = new ArrayList<>(1);
        int statements = StatementCounter.count(() -> turns.add(action.get()));
        return new Counted(turns.getFirst(), statements);
    }

    private void assertSameStatements(Supplier<Turn> dayList) {
        Counted early = counted(dayList);
        removeHours();
        Counted full = counted(dayList);

        OutboundMessage menu = early.turn().replies().getFirst();
        assertThat(((ListMenu) menu).rows())
                .extracting(Row::id)
                .filteredOn(id -> id.startsWith("day:"))
                .hasSize(BotReplies.MAX_DAYS);
        assertThat(full.turn().replies()).containsExactly(new Text(BotReplies.NO_DAYS_TEXT));
        assertThat(early.statements()).isPositive().isEqualTo(full.statements());
        assertThat(full.statements()).isLessThan(BotLists.DAYS_AHEAD);
    }

    @Test
    void dayListReadsTheSameStatementsWhenItStopsEarlyAndWhenItScansAllDays() {
        assertSameStatements(() -> lists.dayList(serviceId, null));
    }

    @Test
    void moveDayListReadsTheSameStatementsWhenItStopsEarlyAndWhenItScansAllDays() {
        Client client = clients.saveAndFlush(new Client("+998900001200", "Bot client"));
        UUID appointmentId = appointments
                .create(client.getId(), serviceId, START, AppointmentSource.MANUAL, EventActor.MASTER)
                .id();
        Upcoming item = changes.own(appointmentId, client.getId()).orElseThrow();

        assertSameStatements(() -> lists.moveDayList(item, null).orElseThrow());
    }
}
