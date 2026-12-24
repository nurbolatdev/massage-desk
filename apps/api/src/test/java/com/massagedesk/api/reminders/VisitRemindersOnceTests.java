package com.massagedesk.api.reminders;

import static com.massagedesk.api.messaging.TestOutboundMessages.MESSAGES_URL;
import static com.massagedesk.api.messaging.TestOutboundMessages.accepted;
import static com.massagedesk.api.schedule.FixedClockConfiguration.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.messaging.OutboundMessages;
import com.massagedesk.api.messaging.TestOutboundMessages;
import com.massagedesk.api.reminders.VisitReminders.Outcome;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.settings.SettingsService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

/** A reminder reaches WhatsApp at most once. The fixed now is 2 November in Tashkent (UTC+5). */
@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
class VisitRemindersOnceTests {

    private static final String PHONE = "+998900001911";
    private static final String SECOND_PHONE = "+998900001912";
    private static final String PHONE_PATTERN = "+99890000191_";

    /** 18:00 on 2 November. */
    private static final Instant EVENING = Instant.parse("2026-11-02T13:00:00Z");
    /** 08:30 on 3 November. */
    private static final Instant MORNING = Instant.parse("2026-11-03T03:30:00Z");
    /** 10:00 on 3 November. */
    private static final Instant TEN = Instant.parse("2026-11-03T05:00:00Z");

    @Autowired
    private VisitReminderStore store;

    @Autowired
    private SettingsService settings;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private JdbcClient jdbcClient;

    @Autowired
    private JsonMapper json;

    private final UUID service = UUID.randomUUID();
    private final List<UUID> appointments = new ArrayList<>();
    private MockRestServiceServer server;
    private OutboundMessages outbound;
    private VisitReminders reminders;
    private UUID client;

    @BeforeEach
    void setUp() {
        cleanUp();
        RestClient.Builder builder = RestClient.builder();
        // parallel senders do not keep an order
        server = MockRestServiceServer.bindTo(builder).ignoreExpectOrder(true).build();
        outbound = TestOutboundMessages.create(
                jdbcClient, builder, json, Clock.fixed(EVENING, ZoneOffset.UTC));
        reminders = instance();
        jdbc.update("insert into services (id, name, duration_min, price, active) values (?, ?, 30, 100, false)",
                service, "Once massage");
        client = client(PHONE);
    }

    @AfterEach
    void cleanUp() {
        String own = "(select id from clients where phone like '" + PHONE_PATTERN + "')";
        appointments.forEach(id -> jdbc.update("delete from events where entity_id = ?", id));
        jdbc.update("delete from appointments where client_id in " + own);
        jdbc.update("delete from messages where conversation_id in "
                + "(select id from conversations where client_id in " + own + ")");
        jdbc.update("delete from conversations where client_id in " + own);
        jdbc.update("delete from clients where phone like ?", PHONE_PATTERN);
        jdbc.update("delete from services where id = ?", service);
    }

    @Test
    void aSecondPassInTheSameWindowSendsNothing() {
        UUID appointment = appointment(TEN);
        expectReminder("day_before", "10:00");

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.SENT);
        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING.plus(Duration.ofMinutes(1)))).isEmpty();

        assertThat(outcomes(appointment)).containsExactly("day_before sent");
        server.verify();
    }

    @Test
    void anotherInstanceOnTheSameDatabaseSendsNothing() {
        UUID appointment = appointment(TEN);
        expectReminder("day_before", "10:00");

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.SENT);
        assertThat(instance().sendDue(ReminderKind.DAY_BEFORE, EVENING)).isEmpty();

        assertThat(outcomes(appointment)).containsExactly("day_before sent");
        server.verify();
    }

    @Test
    void twoInstancesAtOnceSendOneMessagePerAppointment() throws Exception {
        List<UUID> booked = new ArrayList<>();
        for (int hour = 0; hour < 5; hour++) {
            booked.add(appointment(TEN.plus(Duration.ofHours(hour))));
            expectReminder("day_before", (10 + hour) + ":00");
        }
        CyclicBarrier start = new CyclicBarrier(2);
        List<Outcome> outcomes = new ArrayList<>();

        ExecutorService threads = Executors.newFixedThreadPool(2);
        try {
            List<Future<List<Outcome>>> passes = new ArrayList<>();
            for (VisitReminders instance : List.of(reminders, instance())) {
                passes.add(threads.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return instance.sendDue(ReminderKind.DAY_BEFORE, EVENING);
                }));
            }
            for (Future<List<Outcome>> pass : passes) {
                outcomes.addAll(pass.get(30, TimeUnit.SECONDS));
            }
        } finally {
            threads.shutdownNow();
        }

        assertThat(outcomes).hasSize(5).containsOnly(Outcome.SENT);
        booked.forEach(id -> assertThat(outcomes(id)).containsExactly("day_before sent"));
        server.verify();
    }

    @Test
    void aReminderClaimedBeforeACrashIsNotSent() {
        UUID appointment = appointment(TEN);
        assertThat(store.claimNext(ReminderKind.DAY_BEFORE, TEN, TEN.plusSeconds(1), EVENING, EVENING))
                .isPresent();

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).isEmpty();

        assertThat(outcomes(appointment)).containsExactly("day_before -");
        server.verify();
    }

    @Test
    void aFailedSendEndsThePassAndIsNotRepeated() {
        UUID first = appointment(TEN);
        UUID second = appointment(TEN.plus(Duration.ofHours(1)));
        server.expect(requestTo(MESSAGES_URL))
                .andExpect(jsonPath("$.template.components[0].parameters[2].text").value("10:00"))
                .andRespond(withStatus(SERVICE_UNAVAILABLE));
        expectReminder("day_before", "11:00");

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.FAILED);
        assertThat(outcomes(second)).isEmpty();
        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING.plus(Duration.ofMinutes(1))))
                .containsExactly(Outcome.SENT);
        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING.plus(Duration.ofMinutes(2)))).isEmpty();

        assertThat(outcomes(first)).containsExactly("day_before failed");
        assertThat(outcomes(second)).containsExactly("day_before sent");
        server.verify();
    }

    @Test
    void anAcceptedMessageThatCannotBeStoredIsNotRepeated() {
        String taken = "wamid.once-taken";
        jdbc.update("""
                insert into messages (conversation_id, direction, author, body, wa_message_id)
                select id, 'out', 'bot', 'earlier', ? from conversations where client_id = ?""",
                taken, client(SECOND_PHONE));
        UUID appointment = appointment(TEN);
        server.expect(requestTo(MESSAGES_URL)).andRespond(withSuccess(accepted(taken), APPLICATION_JSON));

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.FAILED);
        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING.plus(Duration.ofMinutes(1)))).isEmpty();

        assertThat(outcomes(appointment)).containsExactly("day_before failed");
        server.verify();
    }

    @Test
    void anAppointmentCancelledBetweenPassesIsNotReminded() {
        UUID appointment = appointment(TEN);
        expectReminder("day_before", "10:00");
        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.SENT);

        jdbc.update("update appointments set status = 'cancelled' where id = ?", appointment);

        assertThat(reminders.sendDue(ReminderKind.SAME_DAY, MORNING)).isEmpty();
        assertThat(outcomes(appointment)).containsExactly("day_before sent");
        server.verify();
    }

    @Test
    void aMovedAppointmentIsRemindedOnceAboutTheNewTime() {
        UUID appointment = appointment(TEN);
        expectReminder("day_before", "10:00");
        expectReminder("day_before", "11:00");
        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.SENT);

        // 11:00 on 5 November instead of 10:00 on 3 November
        Instant moved = TEN.plus(Duration.ofDays(2)).plus(Duration.ofHours(1));
        jdbc.update("update appointments set period = tstzrange(?, ?) where id = ?",
                moved.atOffset(ZoneOffset.UTC), moved.plus(Duration.ofMinutes(30)).atOffset(ZoneOffset.UTC),
                appointment);
        jdbc.update("""
                insert into events (id, type, entity_type, entity_id, actor, created_at)
                values (?, 'appointment_rescheduled', 'appointment', ?, 'master', ?)""",
                UUID.randomUUID(), appointment, EVENING.plus(Duration.ofHours(1)).atOffset(ZoneOffset.UTC));
        Instant newEvening = EVENING.plus(Duration.ofDays(2));

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, newEvening)).containsExactly(Outcome.SENT);
        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, newEvening.plus(Duration.ofMinutes(1)))).isEmpty();

        assertThat(outcomes(appointment)).containsExactly("day_before sent", "day_before sent");
        server.verify();
    }

    @Test
    void theDayBeforeAndTheSameDayAreTwoMessages() {
        UUID appointment = appointment(TEN);
        expectReminder("day_before", "10:00");
        expectReminder("same_day", "10:00");

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.SENT);
        assertThat(reminders.sendDue(ReminderKind.SAME_DAY, MORNING)).containsExactly(Outcome.SENT);
        assertThat(reminders.sendDue(ReminderKind.SAME_DAY, MORNING.plus(Duration.ofMinutes(1)))).isEmpty();

        assertThat(outcomes(appointment)).containsExactlyInAnyOrder("day_before sent", "same_day sent");
        server.verify();
    }

    private VisitReminders instance() {
        ReminderProperties properties = new ReminderProperties(
                "ru",
                new ReminderProperties.Reminder("day_before", LocalTime.of(18, 0)),
                new ReminderProperties.Reminder("same_day", LocalTime.of(8, 30)));
        return new VisitReminders(store, settings, outbound, properties, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    /** A client who has written, so there is a conversation to send into. */
    private UUID client(String phone) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into clients (id, phone, name) values (?, ?, 'Once')", id, phone);
        jdbc.update("""
                insert into conversations (id, client_id, last_inbound_at, last_message_at)
                values (?, ?, cast(? as timestamptz), cast(? as timestamptz))""",
                UUID.randomUUID(), id, NOW.atOffset(ZoneOffset.UTC), NOW.atOffset(ZoneOffset.UTC));
        return id;
    }

    private UUID appointment(Instant start) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into appointments (id, client_id, service_id, period, status)
                values (?, ?, ?, tstzrange(?, ?), 'confirmed')""",
                id, client, service, start.atOffset(ZoneOffset.UTC),
                start.plus(Duration.ofMinutes(30)).atOffset(ZoneOffset.UTC));
        appointments.add(id);
        return id;
    }

    /** One request with this template and visit time. */
    private void expectReminder(String template, String time) {
        server.expect(requestTo(MESSAGES_URL))
                .andExpect(jsonPath("$.template.name").value(template))
                .andExpect(jsonPath("$.template.components[0].parameters[2].text").value(time))
                .andRespond(withSuccess(accepted("wamid.once-" + UUID.randomUUID()), APPLICATION_JSON));
    }

    /** Kind and outcome of every reminder of the appointment. */
    private List<String> outcomes(UUID appointment) {
        return jdbc.queryForList(
                "select kind || ' ' || coalesce(outcome, '-') from visit_reminders where appointment_id = ?",
                String.class, appointment);
    }
}
