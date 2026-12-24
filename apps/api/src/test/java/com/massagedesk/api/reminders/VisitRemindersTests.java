package com.massagedesk.api.reminders;

import static com.massagedesk.api.messaging.TestOutboundMessages.MESSAGES_URL;
import static com.massagedesk.api.messaging.TestOutboundMessages.accepted;
import static com.massagedesk.api.schedule.FixedClockConfiguration.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.messaging.OutboundMessages;
import com.massagedesk.api.messaging.TestOutboundMessages;
import com.massagedesk.api.reminders.VisitReminders.Outcome;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.settings.Settings;
import com.massagedesk.api.settings.SettingsService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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

/** The fixed now is 2 November in Tashkent (UTC+5): reminders of that day and visits of the next one. */
@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@ExtendWith(OutputCaptureExtension.class)
class VisitRemindersTests {

    private static final String PHONE = "+998900001901";
    private static final String SECOND_PHONE = "+998900001902";
    private static final String PHONE_PATTERN = "+99890000190_";
    private static final String SERVICE = "Reminder massage";

    /** 18:00 on 2 November. */
    private static final Instant EVENING = Instant.parse("2026-11-02T13:00:00Z");
    /** 08:30 on 3 November. */
    private static final Instant MORNING = Instant.parse("2026-11-03T03:30:00Z");
    /** 10:00 on 3 November. */
    private static final Instant TEN = Instant.parse("2026-11-03T05:00:00Z");
    /** 13:00 on 3 November. */
    private static final Instant ONE = Instant.parse("2026-11-03T08:00:00Z");

    @Autowired
    private VisitReminderStore store;

    @Autowired
    private SettingsService settings;

    @Autowired
    private OutboundMessages contextOutbound;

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
        server = MockRestServiceServer.bindTo(builder).build();
        outbound = TestOutboundMessages.create(
                jdbcClient, builder, json, Clock.fixed(EVENING, ZoneOffset.UTC));
        reminders = reminders(outbound, properties("day_before", "same_day"));
        jdbc.update("insert into services (id, name, duration_min, price, active) values (?, ?, 30, 100, false)",
                service, SERVICE);
        client = client(PHONE, "Aziza");
        conversation(client, NOW);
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
        jdbc.update("update settings set bot_enabled = true");
    }

    @Test
    void remindsOnTheDayBeforeWithTheTemplate() {
        UUID appointment = appointment(client, TEN);
        expectTemplate(PHONE, "day_before", "Aziza", SERVICE, "10:00");

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.SENT);

        assertThat(outcomes(appointment)).containsExactly("day_before sent");
        server.verify();
    }

    @Test
    void remindsOnTheDayOfTheVisitWithTheOtherTemplate() {
        UUID appointment = appointment(client, ONE);
        expectTemplate(PHONE, "same_day", "Aziza", SERVICE, "13:00");

        assertThat(reminders.sendDue(ReminderKind.SAME_DAY, MORNING)).containsExactly(Outcome.SENT);

        assertThat(outcomes(appointment)).containsExactly("same_day sent");
        server.verify();
    }

    @ParameterizedTest
    @CsvSource({
        "2026-11-02T12:59:00Z, false",
        "2026-11-02T13:00:00Z, true",
        "2026-11-02T14:59:00Z, true",
        "2026-11-02T15:00:00Z, false"
    })
    void sendsOnlyInsideTheCatchUpWindow(Instant now, boolean due) {
        appointment(client, TEN);
        if (due) {
            expectTemplate(PHONE, "day_before", "Aziza", SERVICE, "10:00");
        }

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, now)).hasSize(due ? 1 : 0);

        server.verify();
    }

    @Test
    void takesOnlyTomorrowOnTheDayBeforeByTheMastersCalendar() {
        UUID today = appointment(client, Instant.parse("2026-11-02T14:00:00Z"));
        // 00:30 on 3 November in Tashkent, still 2 November in UTC
        UUID justAfterMidnight = appointment(client, Instant.parse("2026-11-02T19:30:00Z"));
        // 00:30 on 4 November in Tashkent, still 3 November in UTC
        UUID dayAfterTomorrow = appointment(client, Instant.parse("2026-11-03T19:30:00Z"));
        expectTemplate(PHONE, "day_before", "Aziza", SERVICE, "00:30");

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.SENT);

        assertThat(outcomes(justAfterMidnight)).containsExactly("day_before sent");
        assertThat(outcomes(today)).isEmpty();
        assertThat(outcomes(dayAfterTomorrow)).isEmpty();
        server.verify();
    }

    @Test
    void takesOnlyTodaysVisitsThatHaveNotStartedInTheMorning() {
        UUID started = appointment(client, MORNING.minus(Duration.ofMinutes(30)));
        UUID today = appointment(client, TEN);
        UUID tomorrow = appointment(client, TEN.plus(Duration.ofDays(1)));
        expectTemplate(PHONE, "same_day", "Aziza", SERVICE, "10:00");

        assertThat(reminders.sendDue(ReminderKind.SAME_DAY, MORNING)).containsExactly(Outcome.SENT);

        assertThat(outcomes(today)).containsExactly("same_day sent");
        assertThat(outcomes(started)).isEmpty();
        assertThat(outcomes(tomorrow)).isEmpty();
        server.verify();
    }

    @ParameterizedTest
    @ValueSource(strings = {"appointment_created", "appointment_rescheduled"})
    void skipsAnAppointmentBookedOrMovedShortlyBeforeTheReminder(String type) {
        UUID appointment = appointment(client, TEN);
        event(appointment, type, EVENING.minus(VisitReminders.SETTLED_FOR).plusSeconds(1));

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING.plus(Duration.ofHours(1)))).isEmpty();

        assertThat(outcomes(appointment)).isEmpty();
        server.verify();
    }

    @Test
    void callsAClientWithoutANamePolitely() {
        jdbc.update("update clients set name = null where id = ?", client);
        appointment(client, TEN);
        expectTemplate(PHONE, "day_before", "уважаемый клиент", SERVICE, "10:00");

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.SENT);

        server.verify();
    }

    @Test
    void cleansTheNameAndTheServiceForTheTemplate() {
        jdbc.update("update clients set name = ? where id = ?", " Aziza\n\tK.     Umarova ", client);
        jdbc.update("update services set name = ? where id = ?", "Back\r\n\tand     neck ", service);
        appointment(client, TEN);
        expectTemplate(PHONE, "day_before", "Aziza K. Umarova", "Back and neck", "10:00");

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.SENT);

        server.verify();
    }

    @Test
    void sendsOutsideTheWindowAndWhileTheMasterAnswers() {
        jdbc.update("""
                update conversations set human_mode = true, last_inbound_at = cast(? as timestamptz)
                where client_id = ?""",
                EVENING.minus(Duration.ofHours(25)).atOffset(ZoneOffset.UTC), client);
        appointment(client, TEN);
        expectTemplate(PHONE, "day_before", "Aziza", SERVICE, "10:00");

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).containsExactly(Outcome.SENT);

        server.verify();
    }

    @Test
    void aClientWhoNeverWroteGetsNothingAndDoesNotStopTheOthers() {
        UUID silent = appointment(client(SECOND_PHONE, "Silent client"), TEN);
        UUID next = appointment(client, ONE);
        expectTemplate(PHONE, "day_before", "Aziza", SERVICE, "13:00");

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING))
                .containsExactly(Outcome.NO_CONVERSATION, Outcome.SENT);

        assertThat(outcomes(silent)).containsExactly("day_before no_conversation");
        assertThat(outcomes(next)).containsExactly("day_before sent");
        server.verify();
    }

    @Test
    void anEmptyTemplateNameTurnsOffOnlyItsKind() {
        UUID appointment = appointment(client, TEN);
        VisitReminders morningOnly = reminders(outbound, properties("", "same_day"));

        assertThat(morningOnly.sendDue(ReminderKind.DAY_BEFORE, EVENING)).isEmpty();
        assertThat(outcomes(appointment)).isEmpty();

        expectTemplate(PHONE, "same_day", "Aziza", SERVICE, "10:00");
        assertThat(morningOnly.sendDue(ReminderKind.SAME_DAY, MORNING)).containsExactly(Outcome.SENT);
        server.verify();
    }

    @Test
    void claimsNothingWhileSendingIsNotConfigured() {
        UUID appointment = appointment(client, TEN);

        assertThat(reminders(contextOutbound, properties("day_before", "same_day"))
                .sendDue(ReminderKind.DAY_BEFORE, EVENING)).isEmpty();

        assertThat(outcomes(appointment)).isEmpty();
    }

    @Test
    void claimsNothingWhileTheBotIsOff() {
        jdbc.update("update settings set bot_enabled = false");
        UUID appointment = appointment(client, TEN);

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING)).isEmpty();

        assertThat(outcomes(appointment)).isEmpty();
        server.verify();
    }

    @Test
    void aFailureOfOneKindDoesNotStopTheOther() {
        Settings current = mock(Settings.class);
        when(current.isBotEnabled()).thenReturn(true);
        when(current.getTimeZone()).thenReturn(ZoneId.of("Asia/Tashkent"));
        SettingsService failingOnce = mock(SettingsService.class);
        when(failingOnce.current()).thenThrow(new IllegalStateException("down")).thenReturn(current);
        UUID appointment = appointment(client, TEN);
        VisitReminders failing = new VisitReminders(store, failingOnce, outbound,
                properties("day_before", "same_day"), Clock.fixed(MORNING, ZoneOffset.UTC));
        expectTemplate(PHONE, "same_day", "Aziza", SERVICE, "10:00");

        failing.tick();

        assertThat(outcomes(appointment)).containsExactly("same_day sent");
        server.verify();
    }

    @Test
    void logsNoNamePhoneOrService(CapturedOutput output) {
        UUID silent = appointment(client(SECOND_PHONE, "Silent client"), TEN);
        UUID failed = appointment(client, ONE);
        server.expect(requestTo(MESSAGES_URL)).andRespond(withStatus(SERVICE_UNAVAILABLE));

        assertThat(reminders.sendDue(ReminderKind.DAY_BEFORE, EVENING))
                .containsExactly(Outcome.NO_CONVERSATION, Outcome.FAILED);

        assertThat(output.getAll())
                .contains("visit reminder NO_CONVERSATION: DAY_BEFORE, appointment " + silent)
                .contains("visit reminder FAILED: DAY_BEFORE, appointment " + failed)
                .doesNotContain("Aziza", "Silent client", SERVICE, PHONE.substring(1), SECOND_PHONE.substring(1));
    }

    private VisitReminders reminders(OutboundMessages messages, ReminderProperties properties) {
        return new VisitReminders(store, settings, messages, properties, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private static ReminderProperties properties(String dayBefore, String sameDay) {
        return new ReminderProperties(
                "ru",
                new ReminderProperties.Reminder(dayBefore, LocalTime.of(18, 0)),
                new ReminderProperties.Reminder(sameDay, LocalTime.of(8, 30)));
    }

    private UUID client(String phone, String name) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into clients (id, phone, name) values (?, ?, ?)", id, phone, name);
        return id;
    }

    private void conversation(UUID clientId, Instant lastInboundAt) {
        jdbc.update("""
                insert into conversations (id, client_id, last_inbound_at, last_message_at)
                values (?, ?, cast(? as timestamptz), cast(? as timestamptz))""",
                UUID.randomUUID(), clientId,
                lastInboundAt.atOffset(ZoneOffset.UTC), lastInboundAt.atOffset(ZoneOffset.UTC));
    }

    private UUID appointment(UUID clientId, Instant start) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into appointments (id, client_id, service_id, period, status)
                values (?, ?, ?, tstzrange(?, ?), 'confirmed')""",
                id, clientId, service, start.atOffset(ZoneOffset.UTC),
                start.plus(Duration.ofMinutes(30)).atOffset(ZoneOffset.UTC));
        appointments.add(id);
        return id;
    }

    private void event(UUID appointment, String type, Instant createdAt) {
        jdbc.update("""
                insert into events (id, type, entity_type, entity_id, actor, created_at)
                values (?, ?, 'appointment', ?, 'master', ?)""",
                UUID.randomUUID(), type, appointment, createdAt.atOffset(ZoneOffset.UTC));
    }

    private void expectTemplate(String phone, String template, String name, String serviceName, String time) {
        server.expect(requestTo(MESSAGES_URL))
                .andExpect(method(POST))
                .andExpect(jsonPath("$.to").value(phone.substring(1)))
                .andExpect(jsonPath("$.type").value("template"))
                .andExpect(jsonPath("$.template.name").value(template))
                .andExpect(jsonPath("$.template.language.code").value("ru"))
                .andExpect(jsonPath("$.template.components[0].parameters.length()").value(3))
                .andExpect(jsonPath("$.template.components[0].parameters[0].text").value(name))
                .andExpect(jsonPath("$.template.components[0].parameters[1].text").value(serviceName))
                .andExpect(jsonPath("$.template.components[0].parameters[2].text").value(time))
                .andRespond(withSuccess(accepted("wamid.reminder-" + UUID.randomUUID()), APPLICATION_JSON));
    }

    /** Kind and outcome of every reminder of the appointment. */
    private List<String> outcomes(UUID appointment) {
        return jdbc.queryForList(
                "select kind || ' ' || coalesce(outcome, '-') from visit_reminders where appointment_id = ?",
                String.class, appointment);
    }
}
