package com.massagedesk.api.bot;

import static com.massagedesk.api.messaging.TestOutboundMessages.MESSAGES_URL;
import static com.massagedesk.api.messaging.TestOutboundMessages.accepted;
import static com.massagedesk.api.schedule.FixedClockConfiguration.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.booking.AppointmentService;
import com.massagedesk.api.booking.AppointmentSource;
import com.massagedesk.api.bot.BotConversations.StoredMessage;
import com.massagedesk.api.bot.ClientNotices.Outcome;
import com.massagedesk.api.clients.Client;
import com.massagedesk.api.clients.ClientRepository;
import com.massagedesk.api.events.EventActor;
import com.massagedesk.api.messaging.OutboundMessages;
import com.massagedesk.api.messaging.TestOutboundMessages;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.schedule.MassageService;
import com.massagedesk.api.schedule.MassageServiceRepository;
import com.massagedesk.api.schedule.WorkingHours;
import com.massagedesk.api.schedule.WorkingHoursRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

/** The database writes the real time into events, so each test dates them relative to the fixed now. */
@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@ExtendWith(OutputCaptureExtension.class)
class ClientNoticesTests {

    private static final String PHONE = "+998900001701";
    private static final String SECOND_PHONE = "+998900001702";
    private static final String PHONE_PATTERN = "+99890000170_";

    private static final Instant TEN = Instant.parse("2026-11-03T05:00:00Z");
    private static final Instant ELEVEN = Instant.parse("2026-11-03T06:00:00Z");
    private static final Instant ONE = Instant.parse("2026-11-03T08:00:00Z");
    private static final Instant THREE = Instant.parse("2026-11-03T10:00:00Z");

    private static final String BOOKED_AT_TEN = "Мастер записал вас на 3 ноября в 10:00.";
    private static final String BOOKED_AT_ONE = "Мастер записал вас на 3 ноября в 13:00.";
    private static final String MOVED_TO_TEN = "Мастер перенёс вашу запись на 3 ноября в 10:00.";
    private static final String MOVED_TO_ONE = "Мастер перенёс вашу запись на 3 ноября в 13:00.";

    @Autowired
    private ClientNoticeStore store;

    @Autowired
    private AppointmentService appointments;

    @Autowired
    private OutboundMessages contextOutbound;

    @Autowired
    private ClientRepository clients;

    @Autowired
    private MassageServiceRepository services;

    @Autowired
    private WorkingHoursRepository workingHours;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private JdbcClient jdbcClient;

    @Autowired
    private Clock clock;

    @Autowired
    private JsonMapper json;

    private MockRestServiceServer server;
    private ClientNotices notices;
    private UUID conversationId;
    private UUID clientId;
    private UUID serviceId;
    private UUID hoursId;

    @BeforeEach
    void setUp() {
        cleanUp();
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        notices = new ClientNotices(
                store, appointments, TestOutboundMessages.create(jdbcClient, builder, json, clock), clock);
        hoursId = workingHours.saveAndFlush(
                new WorkingHours(DayOfWeek.TUESDAY, LocalTime.of(10, 0), LocalTime.of(16, 0))).getId();
        serviceId = services.saveAndFlush(
                new MassageService("Notice", 60, new BigDecimal("100000.00"), 1)).getId();
        conversationId = BotConversations.conversation(clients, jdbc, PHONE);
        clientId = BotConversations.clientIdOf(jdbc, conversationId);
    }

    @AfterEach
    void cleanUp() {
        String own = "(select id from clients where phone like '" + PHONE_PATTERN + "')";
        jdbc.update("delete from events where entity_id in (select id from appointments where client_id in "
                + own + ")");
        jdbc.update("delete from appointments where client_id in " + own);
        jdbc.update("delete from messages where conversation_id in "
                + "(select id from conversations where client_id in " + own + ")");
        jdbc.update("delete from conversations where client_id in " + own);
        jdbc.update("delete from clients where phone like ?", PHONE_PATTERN);
        if (serviceId != null) {
            jdbc.update("delete from services where id = ?", serviceId);
        }
        if (hoursId != null) {
            jdbc.update("delete from working_hours where id = ?", hoursId);
        }
        jdbc.update("update settings set bot_enabled = true");
    }

    @Test
    void tellsTheClientAboutABookingByTheMasterOnce() {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, true);
        settle();
        expectText(PHONE, BOOKED_AT_TEN);

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.SENT);
        assertThat(notices.sendDue(NOW)).isEmpty();

        assertThat(BotConversations.messagesOf(jdbc, conversationId))
                .containsExactly(new StoredMessage("out", "bot", BOOKED_AT_TEN));
        assertThat(outcomes(appointment)).containsExactly("sent");
        server.verify();
    }

    @Test
    void tellsTheClientAboutAMoveByTheAdmin() {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, null);
        jdbc.update("delete from events where entity_id = ?", appointment);
        appointments.reschedule(appointment, ONE, EventActor.ADMIN, true);
        settle();
        expectText(PHONE, MOVED_TO_ONE);

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.SENT);

        server.verify();
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(booleans = false)
    void sendsNothingWhenStaffDidNotAskForIt(Boolean notify) {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, notify);
        settle();

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.OFF);

        assertThat(outcomes(appointment)).containsExactly("off");
        server.verify();
    }

    @Test
    void theLatestDecisionWins() {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, true);
        appointments.reschedule(appointment, ONE, EventActor.MASTER, false);
        settle();

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.OFF);

        server.verify();
    }

    @Test
    void aBookingMovedBeforeSendingGivesOneMessageWithTheFinalTime() {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, true);
        appointments.reschedule(appointment, ONE, EventActor.MASTER, true);
        settle();
        expectText(PHONE, BOOKED_AT_ONE);

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.SENT);

        server.verify();
    }

    @Test
    void aRepeatedMoveToTheSameTimeSendsNothingMore() {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, null);
        jdbc.update("delete from events where entity_id = ?", appointment);
        appointments.reschedule(appointment, ONE, EventActor.MASTER, true);
        settle();
        expectText(PHONE, MOVED_TO_ONE);
        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.SENT);

        appointments.reschedule(appointment, ONE, EventActor.MASTER, true);
        jdbc.update("""
                update events set created_at = cast(? as timestamptz)
                where entity_id = ? and id not in (select event_id from client_notices)""",
                NOW.minus(Duration.ofMinutes(2)).atOffset(ZoneOffset.UTC), appointment);

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.SKIPPED);
        server.verify();
    }

    @Test
    void aMoveThereAndBackSendsNothing() {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, null);
        jdbc.update("delete from events where entity_id = ?", appointment);
        appointments.reschedule(appointment, ONE, EventActor.MASTER, true);
        appointments.reschedule(appointment, TEN, EventActor.MASTER, true);
        settleInOrder(appointment);

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.SKIPPED);

        server.verify();
    }

    @Test
    void aMoveBackAfterTheBotMovedTheAppointmentIsSent() {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, null);
        jdbc.update("delete from events where entity_id = ?", appointment);
        appointments.reschedule(appointment, ONE, EventActor.MASTER, true);
        appointments.reschedule(appointment, THREE, EventActor.BOT);
        appointments.reschedule(appointment, TEN, EventActor.MASTER, true);
        settleInOrder(appointment);
        expectText(PHONE, MOVED_TO_TEN);

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.SENT);

        server.verify();
    }

    @Test
    void aMoveRepeatedWithinTheMinuteStillGivesOneMessage() {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, null);
        jdbc.update("delete from events where entity_id = ?", appointment);
        appointments.reschedule(appointment, ONE, EventActor.MASTER, true);
        appointments.reschedule(appointment, ONE, EventActor.MASTER, true);
        settleInOrder(appointment);
        expectText(PHONE, MOVED_TO_ONE);

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.SENT);

        server.verify();
    }

    @ParameterizedTest
    @EnumSource(value = EventActor.class, names = {"BOT", "CLIENT"})
    void skipsAStaffChangeThatTheClientHasMovedSince(EventActor actor) {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, true);
        appointments.reschedule(appointment, ONE, actor);
        settleInOrder(appointment);

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.SKIPPED);

        server.verify();
    }

    @Test
    void skipsACancelledAppointment() {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, true);
        appointments.cancel(appointment, EventActor.MASTER);
        settle();

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.SKIPPED);

        server.verify();
    }

    @Test
    void skipsAnAppointmentThatHasStarted() {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, true);
        date(appointment, TEN.minus(Duration.ofMinutes(5)));

        assertThat(notices.sendDue(TEN)).containsExactly(Outcome.SKIPPED);

        server.verify();
    }

    @Test
    void leavesTheBotsOwnBookingsAlone() {
        book(clientId, TEN, EventActor.BOT, true);
        settle();

        assertThat(notices.sendDue(NOW)).isEmpty();

        server.verify();
    }

    @Test
    void sendsNothingOutsideTheWindow() {
        jdbc.update("update conversations set last_inbound_at = cast(? as timestamptz) where id = ?",
                NOW.minus(Duration.ofHours(25)).atOffset(ZoneOffset.UTC), conversationId);
        UUID silent = clients.saveAndFlush(new Client(SECOND_PHONE, "Silent client")).getId();
        UUID first = book(clientId, TEN, EventActor.MASTER, true);
        UUID second = book(silent, ELEVEN, EventActor.MASTER, true);
        date(first, NOW.minus(Duration.ofMinutes(6)));
        date(second, NOW.minus(Duration.ofMinutes(5)));

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.WINDOW_CLOSED, Outcome.WINDOW_CLOSED);

        assertThat(outcomes(first)).containsExactly("window_closed");
        assertThat(outcomes(second)).containsExactly("window_closed");
        server.verify();
    }

    @Test
    void aFailedSendIsNotRetriedAndDoesNotStopTheOthers() {
        UUID otherConversation = BotConversations.conversation(clients, jdbc, SECOND_PHONE);
        UUID first = book(clientId, TEN, EventActor.MASTER, true);
        UUID second = book(
                BotConversations.clientIdOf(jdbc, otherConversation), ONE, EventActor.MASTER, true);
        date(first, NOW.minus(Duration.ofMinutes(6)));
        date(second, NOW.minus(Duration.ofMinutes(5)));
        server.expect(requestTo(MESSAGES_URL)).andRespond(withStatus(SERVICE_UNAVAILABLE));
        expectText(SECOND_PHONE, BOOKED_AT_ONE);

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.FAILED, Outcome.SENT);
        assertThat(notices.sendDue(NOW)).isEmpty();

        assertThat(outcomes(first)).containsExactly("failed");
        assertThat(outcomes(second)).containsExactly("sent");
        server.verify();
    }

    @Test
    void sendsWhileTheMasterAnswersAndTheBotIsOff() {
        jdbc.update("update conversations set human_mode = true where id = ?", conversationId);
        jdbc.update("update settings set bot_enabled = false");
        book(clientId, TEN, EventActor.MASTER, true);
        settle();
        expectText(PHONE, BOOKED_AT_TEN);

        assertThat(notices.sendDue(NOW)).containsExactly(Outcome.SENT);

        assertThat(jdbc.queryForObject(
                "select human_mode from conversations where id = ?", Boolean.class, conversationId)).isTrue();
        server.verify();
    }

    @Test
    void claimsNothingWhileSendingIsNotConfigured() {
        UUID appointment = book(clientId, TEN, EventActor.MASTER, true);
        settle();
        ClientNotices unconfigured = new ClientNotices(store, appointments, contextOutbound, clock);

        assertThat(unconfigured.sendDue(NOW)).isEmpty();

        assertThat(outcomes(appointment)).isEmpty();
    }

    @Test
    void logsNoNamePhoneOrText(CapturedOutput output) {
        UUID silent = clients.saveAndFlush(new Client(SECOND_PHONE, "Silent client")).getId();
        UUID first = book(clientId, TEN, EventActor.MASTER, true);
        UUID second = book(silent, ELEVEN, EventActor.MASTER, true);
        date(first, NOW.minus(Duration.ofMinutes(6)));
        date(second, NOW.minus(Duration.ofMinutes(5)));
        server.expect(requestTo(MESSAGES_URL)).andRespond(withStatus(SERVICE_UNAVAILABLE));

        notices.sendDue(NOW);

        assertThat(output.getAll())
                .contains("client notice FAILED: appointment " + first)
                .contains("client notice WINDOW_CLOSED: appointment " + second)
                .doesNotContain("Bot client", "Silent client", PHONE.substring(1), SECOND_PHONE.substring(1),
                        "Мастер записал");
    }

    private UUID book(UUID client, Instant start, EventActor actor, Boolean notify) {
        return appointments.create(client, serviceId, start, AppointmentSource.MANUAL, actor, null, notify).id();
    }

    /** Dates all events long enough ago to be sent at the fixed now. */
    private void settle() {
        jdbc.update("""
                update events set created_at = cast(? as timestamptz)
                where entity_id in (
                    select id from appointments
                    where client_id in (select id from clients where phone like ?))""",
                NOW.minus(Duration.ofMinutes(5)).atOffset(ZoneOffset.UTC), PHONE_PATTERN);
        jdbc.update("""
                update events set created_at = created_at + interval '1 second'
                where type <> 'appointment_created'
                  and entity_id in (
                      select id from appointments
                      where client_id in (select id from clients where phone like ?))""",
                PHONE_PATTERN);
    }

    /** Like {@link #settle()} for one appointment, keeping its events in the order they happened. */
    private void settleInOrder(UUID appointment) {
        jdbc.update("""
                update events set created_at = cast(? as timestamptz) + (created_at - (
                    select min(created_at) from events where entity_id = ?))
                where entity_id = ?""",
                NOW.minus(Duration.ofMinutes(5)).atOffset(ZoneOffset.UTC), appointment, appointment);
    }

    private void date(UUID appointment, Instant createdAt) {
        jdbc.update("update events set created_at = cast(? as timestamptz) where entity_id = ?",
                createdAt.atOffset(ZoneOffset.UTC), appointment);
    }

    private void expectText(String phone, String text) {
        server.expect(requestTo(MESSAGES_URL))
                .andExpect(method(POST))
                .andExpect(jsonPath("$.to").value(phone.substring(1)))
                .andExpect(jsonPath("$.text.body").value(text))
                .andRespond(withSuccess(accepted("wamid.notice-" + phone.substring(1)), APPLICATION_JSON));
    }

    private List<String> outcomes(UUID appointment) {
        return jdbc.queryForList("""
                select n.outcome from client_notices n join events e on e.id = n.event_id
                where e.entity_id = ? and n.outcome is not null""", String.class, appointment);
    }
}
