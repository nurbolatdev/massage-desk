package com.massagedesk.api.bot;

import static com.massagedesk.api.bot.BotConversations.bot;
import static com.massagedesk.api.bot.BotConversations.buttonIds;
import static com.massagedesk.api.bot.BotConversations.cleanUp;
import static com.massagedesk.api.bot.BotConversations.clientIdOf;
import static com.massagedesk.api.bot.BotConversations.conversation;
import static com.massagedesk.api.bot.BotConversations.interactiveBodyOf;
import static com.massagedesk.api.bot.BotConversations.reply;
import static com.massagedesk.api.bot.BotConversations.requestJson;
import static com.massagedesk.api.bot.BotConversations.rowIds;
import static com.massagedesk.api.bot.BotConversations.saveDirect;
import static com.massagedesk.api.bot.BotConversations.textOf;
import static com.massagedesk.api.messaging.TestOutboundMessages.MESSAGES_URL;
import static com.massagedesk.api.messaging.TestOutboundMessages.accepted;
import static com.massagedesk.api.schedule.FixedClockConfiguration.NOW;
import static java.util.concurrent.TimeUnit.SECONDS;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.booking.AppointmentRepository;
import com.massagedesk.api.booking.AppointmentService;
import com.massagedesk.api.booking.AppointmentService.AppointmentView;
import com.massagedesk.api.booking.AppointmentSource;
import com.massagedesk.api.bot.BotSession.Step;
import com.massagedesk.api.clients.ClientRepository;
import com.massagedesk.api.events.EventActor;
import com.massagedesk.api.messaging.TestOutboundMessages;
import com.massagedesk.api.push.PushMessage;
import com.massagedesk.api.push.PushSender;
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
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@ExtendWith(OutputCaptureExtension.class)
class BookingBotPushTests {

    private static final LocalDate TUESDAY = LocalDate.of(2026, 11, 3);
    private static final Instant START = Instant.parse("2026-11-03T05:00:00Z");
    private static final Instant END = Instant.parse("2026-11-03T06:00:00Z");
    private static final Instant NEW_START = Instant.parse("2026-11-03T07:00:00Z");
    private static final Instant NEW_END = Instant.parse("2026-11-03T08:00:00Z");
    private static final String BOOKED_TEXT =
            "Вы записаны:\nКлассический массаж\nВторник, 3 ноября, 10:00\n60\u00a0мин · 8\u00a0000\u00a0₸\nЖдём вас!";
    private static final String CANCELLED_TEXT =
            "Запись отменена:\nКлассический массаж\nВторник, 3 ноября, 10:00";
    private static final String MOVED_TEXT = """
            Запись перенесена:
            Классический массаж
            Вторник, 3 ноября, 12:00
            Ждём вас!""";

    private record StoredAppointment(UUID id, Instant startAt, Instant endAt, String source, String status) {
    }

    @Autowired private ApplicationContext context;
    @Autowired private BotSessionStore sessions;
    @Autowired private AppointmentService appointments;
    @Autowired private AppointmentRepository appointmentRepository;
    @Autowired private MassageServiceRepository serviceRepository;
    @Autowired private WorkingHoursRepository workingHoursRepository;
    @Autowired private ClientRepository clients;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private JdbcClient jdbcClient;
    @Autowired private Clock clock;
    @Autowired private JsonMapper json;

    @MockitoBean
    private PushSender pushSender;

    private MockRestServiceServer server;
    private BookingBot bot;
    private MassageService service;
    private UUID serviceId;
    private UUID hoursId;

    @BeforeEach
    void setUp() {
        cleanAll();
        when(pushSender.enabled()).thenReturn(true);
        hoursId = workingHoursRepository
                .saveAndFlush(new WorkingHours(DayOfWeek.TUESDAY, LocalTime.of(10, 0), LocalTime.of(16, 0)))
                .getId();
        service = serviceRepository
                .saveAndFlush(new MassageService("Классический массаж", 60, new BigDecimal("8000.00"), 1));
        serviceId = service.getId();

        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        bot = bot(context, TestOutboundMessages.create(jdbcClient, builder, json, clock));
    }

    @AfterEach
    void tearDown() {
        cleanAll();
        jdbc.update("delete from services where id = ?", serviceId);
        jdbc.update("delete from working_hours where id = ?", hoursId);
    }

    @Test
    void confirmBookingSendsReplyStoresBotAppointmentAndNotifiesMaster() {
        UUID id = conversation(clients, jdbc, "+998900001201");
        UUID clientId = clientIdOf(jdbc, id);
        sessions.save(
                id,
                new BotSession(Step.CONFIRM, serviceId, TUESDAY, START, null),
                NOW.minus(Duration.ofMinutes(1)));

        expectBookedReply("wamid.bot-push-booked-1");

        bot.on(reply(jdbc, id, BotReplies.CONFIRM_PREFIX + serviceId + ":" + START));

        server.verify();
        List<StoredAppointment> stored = appointmentsOf(clientId);
        assertThat(stored).hasSize(1);
        StoredAppointment row = stored.getFirst();
        assertThat(row.startAt()).isEqualTo(START);
        assertThat(row.endAt()).isEqualTo(END);
        assertThat(row.source()).isEqualTo("bot");
        assertThat(row.status()).isEqualTo("confirmed");

        List<PushMessage> pushes = awaitPushes();
        assertThat(pushes).hasSize(1);
        PushMessage push = pushes.getFirst();
        assertThat(push.title()).isEqualTo("Новая запись");
        assertThat(push.body()).isEqualTo("Bot client, вт 3 нояб., 10:00 · Классический массаж");
        assertThat(push.data()).isEqualTo(Map.of(
                "type", "appointment_created",
                "appointmentId", row.id().toString()));
        assertThat(push.channelId()).isEqualTo("appointments");
    }

    @Test
    void staleConfirmReadReplayDoesNotSendSecondCreatedNotification() {
        UUID id = conversation(clients, jdbc, "+998900001202");
        UUID clientId = clientIdOf(jdbc, id);
        Instant sessionAt = NOW.minus(Duration.ofMinutes(1));
        BotSession confirmSession = new BotSession(Step.CONFIRM, serviceId, TUESDAY, START, null);
        sessions.save(id, confirmSession, sessionAt);

        expectBookedReply("wamid.bot-push-replay-1");
        expectBookedReply("wamid.bot-push-replay-2");
        expectCancelledReply("wamid.bot-push-replay-cancel");

        bot.on(reply(jdbc, id, BotReplies.CONFIRM_PREFIX + serviceId + ":" + START));

        // Stale read: another worker read the same CONFIRM session with the same updated_at.
        sessions.save(id, confirmSession, sessionAt);
        bot.on(reply(jdbc, id, BotReplies.CONFIRM_PREFIX + serviceId + ":" + START));

        List<StoredAppointment> stored = appointmentsOf(clientId);
        assertThat(stored).hasSize(1);
        UUID appointmentId = stored.getFirst().id();

        // Marker: cancel through the bot to prove the replay queued no second created push.
        sessions.save(
                id,
                new BotSession(Step.CANCEL_CONFIRM, null, null, null, appointmentId),
                NOW.minus(Duration.ofMinutes(1)));
        bot.on(reply(jdbc, id, BotReplies.CANCEL_CONFIRM_PREFIX + appointmentId));

        server.verify();
        assertThat(appointmentsOf(clientId))
                .containsExactly(new StoredAppointment(appointmentId, START, END, "bot", "cancelled"));

        List<PushMessage> pushes = awaitPushes(2);
        assertThat(pushes).containsExactly(
                createdPush(appointmentId, "Bot client, вт 3 нояб., 10:00 · Классический массаж"),
                cancelledPush(appointmentId, "Bot client, вт 3 нояб., 10:00 — время освободилось"));
    }

    @Test
    void cancelThroughBotSendsCancelledNotification() {
        UUID id = conversation(clients, jdbc, "+998900001203");
        UUID clientId = clientIdOf(jdbc, id);
        UUID appointmentId = appointments
                .create(clientId, serviceId, START, AppointmentSource.MANUAL, EventActor.MASTER)
                .id();
        sessions.save(
                id,
                new BotSession(Step.CANCEL_CONFIRM, null, null, null, appointmentId),
                NOW.minus(Duration.ofMinutes(1)));

        expectCancelledReply("wamid.bot-push-cancelled");

        bot.on(reply(jdbc, id, BotReplies.CANCEL_CONFIRM_PREFIX + appointmentId));

        server.verify();
        assertThat(appointmentsOf(clientId))
                .containsExactly(new StoredAppointment(appointmentId, START, END, "manual", "cancelled"));

        List<PushMessage> pushes = awaitPushes();
        assertThat(pushes).containsExactly(
                cancelledPush(appointmentId, "Bot client, вт 3 нояб., 10:00 — время освободилось"));
    }

    @Test
    void moveThroughBotSendsRescheduledNotification() {
        UUID id = conversation(clients, jdbc, "+998900001204");
        UUID clientId = clientIdOf(jdbc, id);
        UUID appointmentId = appointments
                .create(clientId, serviceId, START, AppointmentSource.MANUAL, EventActor.MASTER)
                .id();
        sessions.save(
                id,
                new BotSession(Step.CONFIRM, null, TUESDAY, NEW_START, appointmentId),
                NOW.minus(Duration.ofMinutes(1)));

        server.expect(requestTo(MESSAGES_URL))
                .andExpect(method(POST))
                .andExpect(request -> {
                    JsonNode body = requestJson(json, request);
                    assertThat(body.path("type").asString()).isEqualTo("text");
                    assertThat(textOf(body)).isEqualTo(MOVED_TEXT);
                })
                .andRespond(withSuccess(accepted("wamid.bot-push-moved"), APPLICATION_JSON));

        bot.on(reply(jdbc, id, BotReplies.MOVE_CONFIRM_PREFIX + appointmentId + ":" + NEW_START));

        server.verify();
        assertThat(appointmentsOf(clientId))
                .containsExactly(new StoredAppointment(appointmentId, NEW_START, NEW_END, "manual", "confirmed"));

        List<PushMessage> pushes = awaitPushes();
        assertThat(pushes).containsExactly(new PushMessage(
                "Перенос",
                "Bot client → вт 3 нояб., 12:00",
                Map.of("type", "appointment_rescheduled", "appointmentId", appointmentId.toString()),
                "appointments"));
    }

    @Test
    void timeTakenOnConfirmRepliesWithAvailableTimesAndSendsNoNotification() {
        UUID id = conversation(clients, jdbc, "+998900001205");
        UUID clientId = clientIdOf(jdbc, id);
        UUID occupiedConversation = conversation(clients, jdbc, "+998900001209");
        saveDirect(clients, appointmentRepository, jdbc, service, occupiedConversation, START);

        sessions.save(
                id,
                new BotSession(Step.CONFIRM, serviceId, TUESDAY, START, null),
                NOW.minus(Duration.ofMinutes(1)));

        server.expect(requestTo(MESSAGES_URL))
                .andExpect(method(POST))
                .andExpect(request -> {
                    JsonNode body = requestJson(json, request);
                    assertThat(body.path("type").asString()).isEqualTo("text");
                    assertThat(textOf(body)).isEqualTo(BotReplies.TIME_TAKEN_TEXT);
                })
                .andRespond(withSuccess(accepted("wamid.bot-push-taken-text"), APPLICATION_JSON));
        server.expect(requestTo(MESSAGES_URL))
                .andExpect(method(POST))
                .andExpect(request -> {
                    List<String> ids = rowIds(requestJson(json, request));
                    assertThat(ids).doesNotContain("time:2026-11-03T05:00:00Z", "time:2026-11-03T05:30:00Z");
                    assertThat(ids.getFirst()).isEqualTo("time:2026-11-03T06:00:00Z");
                })
                .andRespond(withSuccess(accepted("wamid.bot-push-taken-list"), APPLICATION_JSON));

        bot.on(reply(jdbc, id, BotReplies.CONFIRM_PREFIX + serviceId + ":" + START));

        server.verify();
        assertThat(sessions.load(id).orElseThrow().session())
                .isEqualTo(new BotSession(Step.TIME, serviceId, TUESDAY, null, null));
        assertThat(appointmentsOf(clientId)).isEmpty();

        AppointmentView marker = appointments.create(
                clientId, serviceId, NEW_START, AppointmentSource.BOT, EventActor.BOT);

        assertThat(awaitPushes()).containsExactly(
                createdPush(marker.id(), "Bot client, вт 3 нояб., 12:00 · Классический массаж"));
    }

    @Test
    void slowPushDoesNotDelayBotReplyOrBookingStorage() throws InterruptedException {
        CountDownLatch sendStarted = new CountDownLatch(1);
        CountDownLatch releaseSend = new CountDownLatch(1);
        doAnswer(invocation -> {
            sendStarted.countDown();
            assertThat(releaseSend.await(5, SECONDS)).isTrue();
            return null;
        }).when(pushSender).sendToAllDevices(any());

        UUID id = conversation(clients, jdbc, "+998900001206");
        UUID clientId = clientIdOf(jdbc, id);
        sessions.save(
                id,
                new BotSession(Step.CONFIRM, serviceId, TUESDAY, START, null),
                NOW.minus(Duration.ofMinutes(1)));
        expectBookedReply("wamid.bot-push-slow");

        UUID appointmentId;
        try {
            bot.on(reply(jdbc, id, BotReplies.CONFIRM_PREFIX + serviceId + ":" + START));

            server.verify();
            List<StoredAppointment> stored = appointmentsOf(clientId);
            assertThat(stored).hasSize(1);
            appointmentId = stored.getFirst().id();
            assertThat(stored.getFirst())
                    .isEqualTo(new StoredAppointment(appointmentId, START, END, "bot", "confirmed"));
            assertThat(sendStarted.await(5, SECONDS)).isTrue();
            assertThat(releaseSend.getCount()).isEqualTo(1L);
        } finally {
            releaseSend.countDown();
        }

        assertThat(awaitPushes()).containsExactly(
                createdPush(appointmentId, "Bot client, вт 3 нояб., 10:00 · Классический массаж"));
    }

    @Test
    void failingPushDoesNotBreakBotReplyAndSubsequentCancelStillNotifies() {
        doThrow(new IllegalStateException("push gateway failure"))
                .doNothing()
                .when(pushSender)
                .sendToAllDevices(any());

        UUID id = conversation(clients, jdbc, "+998900001207");
        UUID clientId = clientIdOf(jdbc, id);
        sessions.save(
                id,
                new BotSession(Step.CONFIRM, serviceId, TUESDAY, START, null),
                NOW.minus(Duration.ofMinutes(1)));
        expectBookedReply("wamid.bot-push-fail-booked");
        expectCancelledReply("wamid.bot-push-fail-cancelled");

        bot.on(reply(jdbc, id, BotReplies.CONFIRM_PREFIX + serviceId + ":" + START));

        List<StoredAppointment> stored = appointmentsOf(clientId);
        assertThat(stored).hasSize(1);
        UUID appointmentId = stored.getFirst().id();
        assertThat(stored.getFirst())
                .isEqualTo(new StoredAppointment(appointmentId, START, END, "bot", "confirmed"));

        sessions.save(
                id,
                new BotSession(Step.CANCEL_CONFIRM, null, null, null, appointmentId),
                NOW.minus(Duration.ofMinutes(1)));
        bot.on(reply(jdbc, id, BotReplies.CANCEL_CONFIRM_PREFIX + appointmentId));

        server.verify();
        assertThat(appointmentsOf(clientId))
                .containsExactly(new StoredAppointment(appointmentId, START, END, "bot", "cancelled"));

        assertThat(awaitPushes(2)).containsExactly(
                createdPush(appointmentId, "Bot client, вт 3 нояб., 10:00 · Классический массаж"),
                cancelledPush(appointmentId, "Bot client, вт 3 нояб., 10:00 — время освободилось"));
    }

    private void expectBookedReply(String messageId) {
        server.expect(requestTo(MESSAGES_URL))
                .andExpect(method(POST))
                .andExpect(request -> {
                    JsonNode body = requestJson(json, request);
                    assertThat(body.path("type").asString()).isEqualTo("text");
                    assertThat(textOf(body)).isEqualTo(BOOKED_TEXT);
                })
                .andRespond(withSuccess(accepted(messageId), APPLICATION_JSON));
    }

    private void expectCancelledReply(String messageId) {
        server.expect(requestTo(MESSAGES_URL))
                .andExpect(method(POST))
                .andExpect(request -> {
                    JsonNode body = requestJson(json, request);
                    assertThat(interactiveBodyOf(body)).isEqualTo(CANCELLED_TEXT);
                    assertThat(buttonIds(body)).containsExactly("book");
                })
                .andRespond(withSuccess(accepted(messageId), APPLICATION_JSON));
    }

    private List<StoredAppointment> appointmentsOf(UUID clientId) {
        return jdbc.query(
                """
                select id, lower(period) as start_at, upper(period) as end_at, source, status
                from appointments where client_id = ?""",
                (rs, rowNum) -> new StoredAppointment(
                        rs.getObject("id", UUID.class),
                        rs.getObject("start_at", OffsetDateTime.class).toInstant(),
                        rs.getObject("end_at", OffsetDateTime.class).toInstant(),
                        rs.getString("source"),
                        rs.getString("status")),
                clientId);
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

    private static PushMessage createdPush(UUID appointmentId, String body) {
        return new PushMessage(
                "Новая запись",
                body,
                Map.of("type", "appointment_created", "appointmentId", appointmentId.toString()),
                "appointments");
    }

    private static PushMessage cancelledPush(UUID appointmentId, String body) {
        return new PushMessage(
                "Отмена",
                body,
                Map.of("type", "appointment_cancelled", "appointmentId", appointmentId.toString()),
                "appointments");
    }

    private void cleanAll() {
        jdbc.update("""
                delete from idempotency_keys
                where client_id in (select id from clients where phone like '+99890000120_')
                   or appointment_id in (
                       select id from appointments
                       where client_id in (select id from clients where phone like '+99890000120_')
                   )""");
        cleanUp(jdbc);
    }
}
