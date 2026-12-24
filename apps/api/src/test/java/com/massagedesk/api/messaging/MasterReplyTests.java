package com.massagedesk.api.messaging;

import static com.massagedesk.api.messaging.OutboundRows.conversation;
import static com.massagedesk.api.messaging.OutboundRows.messagesOf;
import static com.massagedesk.api.schedule.FixedClockConfiguration.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.clients.ClientService;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.security.StaffRole;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Not transactional: sending inside a database transaction is refused. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
class MasterReplyTests {

    private static final String PHONES = "+99890000150%";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ConversationStore store;

    @Autowired
    private ClientService clients;

    @Autowired
    private JdbcTemplate jdbc;

    @MockitoBean
    private WhatsAppClient whatsApp;

    @BeforeEach
    @AfterEach
    void removeOwnRows() {
        jdbc.update("""
                delete from events
                where entity_id in (
                    select v.id from conversations v
                    join clients c on c.id = v.client_id
                    where c.phone like ?)""", PHONES);
        OutboundRows.deleteByPhoneLike(jdbc, PHONES);
    }

    @Test
    void replyIsSentAndTheMasterTakesTheConversationOver() throws Exception {
        UUID id = askingForHelp("+998900001501", NOW.minus(Duration.ofHours(1)));
        store.addInbound(id, "wamid.reply-in-1", "Можно в пять?", NOW.minus(Duration.ofHours(1)));
        when(whatsApp.send(anyString(), any())).thenReturn("wamid.reply-1");

        reply(id, "Приходите в пять")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNotEmpty())
                .andExpect(jsonPath("$.author").value("master"))
                .andExpect(jsonPath("$.text").value("Приходите в пять"))
                .andExpect(jsonPath("$.at").value(org.hamcrest.Matchers.endsWith("+05:00")))
                .andExpect(jsonPath("$.deliveryFailed").value(false));

        verify(whatsApp).send("+998900001501", new OutboundMessage.Text("Приходите в пять"));
        assertThat(flags(id)).containsEntry("human_mode", true).containsEntry("needs_attention", false);
        assertThat(events(id)).containsExactly(modeEvent("master"));
        send(get("/conversations/" + id), StaffRole.MASTER)
                .andExpect(jsonPath("$.waiting").value(false));
        send(get("/conversations/" + id + "/messages"), StaffRole.MASTER)
                .andExpect(jsonPath("$[0].text").value("Приходите в пять"));
    }

    @Test
    void secondReplyWritesNoSecondEvent() throws Exception {
        UUID id = askingForHelp("+998900001502", NOW.minus(Duration.ofHours(1)));
        when(whatsApp.send(anyString(), any())).thenReturn("wamid.reply-2", "wamid.reply-3");

        reply(id, "Да").andExpect(status().isCreated());
        reply(id, "Жду вас").andExpect(status().isCreated());

        assertThat(events(id)).hasSize(1);
    }

    @Test
    void adminRepliesAsTheMasterAndIsTheActorOfTheChange() throws Exception {
        UUID id = askingForHelp("+998900001503", NOW.minus(Duration.ofHours(1)));
        when(whatsApp.send(anyString(), any())).thenReturn("wamid.reply-4");

        send(replyRequest(id, "{\"text\": \"Да\"}"), StaffRole.ADMIN)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.author").value("master"));

        assertThat(events(id)).containsExactly(modeEvent("admin"));
    }

    @Test
    void clientWritingDuringTheSendStaysWaiting() throws Exception {
        UUID id = askingForHelp("+998900001504", NOW.minus(Duration.ofHours(1)));
        when(whatsApp.send(anyString(), any())).thenAnswer(invocation -> {
            store.addInbound(id, "wamid.reply-in-2", "Или в шесть?", NOW);
            return "wamid.reply-5";
        });

        reply(id, "Приходите в пять").andExpect(status().isCreated());

        send(get("/conversations/" + id), StaffRole.MASTER)
                .andExpect(jsonPath("$.waiting").value(true));
    }

    @Test
    void holdsNoTransactionAndNoRowLockDuringTheSend() throws Exception {
        UUID id = askingForHelp("+998900001505", NOW.minus(Duration.ofHours(1)));
        when(whatsApp.send(anyString(), any())).thenAnswer(invocation -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            // Another thread means another connection, which would wait for a lock held by the request.
            int updated = CompletableFuture
                    .supplyAsync(() -> jdbc.update(
                            "update conversations set last_message_at = last_message_at where id = ?", id))
                    .get(5, TimeUnit.SECONDS);
            assertThat(updated).isOne();
            return "wamid.reply-6";
        });

        reply(id, "Да").andExpect(status().isCreated());
    }

    @Test
    void surroundingWhitespaceIsRemoved() throws Exception {
        UUID id = askingForHelp("+998900001506", NOW.minus(Duration.ofHours(1)));
        when(whatsApp.send(anyString(), any())).thenReturn("wamid.reply-7");

        reply(id, "  \\u2003Да \\n")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.text").value("Да"));

        verify(whatsApp).send("+998900001506", new OutboundMessage.Text("Да"));
    }

    @Test
    void closedWindowIsAConflictAndNothingIsSent() throws Exception {
        UUID id = askingForHelp("+998900001507", NOW.minus(Duration.ofHours(25)));

        assertRefused(id, 409, "REPLY_WINDOW_CLOSED", "the 24-hour reply window is closed");

        verifyNoInteractions(whatsApp);
    }

    @Test
    void clientWhoNeverWroteCannotBeAnswered() throws Exception {
        UUID id = askingForHelp("+998900001508", null);

        assertRefused(id, 409, "REPLY_WINDOW_CLOSED", "the 24-hour reply window is closed");

        verifyNoInteractions(whatsApp);
    }

    @Test
    void windowClosedByWhatsAppIsAConflict() throws Exception {
        UUID id = askingForHelp("+998900001509", NOW.minus(Duration.ofHours(1)));
        when(whatsApp.send(anyString(), any()))
                .thenThrow(new WhatsAppSendException(WhatsAppSendException.Reason.REJECTED, 400, 131047));

        assertRefused(id, 409, "REPLY_WINDOW_CLOSED", "the 24-hour reply window is closed");
    }

    @ParameterizedTest
    @EnumSource(names = {"UNAVAILABLE", "REJECTED", "NOT_CONFIGURED"})
    void failedSendIsBadGatewayAndChangesNothing(WhatsAppSendException.Reason reason) throws Exception {
        UUID id = askingForHelp("+998900001500", NOW.minus(Duration.ofHours(1)));
        when(whatsApp.send(anyString(), any())).thenThrow(new WhatsAppSendException(reason, 503, null));

        assertRefused(id, 502, "MESSAGE_NOT_SENT", "WhatsApp did not accept the message");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{}",
            "{\"text\": \"   \"}",
            "{\"text\": \"\\u2003\\u2003\"}",
            "{\"text\": \"a\\u0000b\"}"})
    void invalidTextIsBadRequest(String body) throws Exception {
        assertInvalid(body);
    }

    @Test
    void tooLongTextIsBadRequest() throws Exception {
        assertInvalid("{\"text\": \"" + "я".repeat(4097) + "\"}");
    }

    @Test
    void unknownConversationIsNotFound() throws Exception {
        reply(UUID.randomUUID(), "Да")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("CONVERSATION_NOT_FOUND"));

        verifyNoInteractions(whatsApp);
    }

    private void assertRefused(UUID id, int httpStatus, String code, String detail) throws Exception {
        Map<String, Object> flags = flags(id);
        int messages = messagesOf(jdbc, id).size();
        List<Map<String, Object>> events = events(id);

        reply(id, "Да")
                .andExpect(status().is(httpStatus))
                .andExpect(content().contentTypeCompatibleWith("application/problem+json"))
                .andExpect(jsonPath("$.code").value(code))
                .andExpect(jsonPath("$.detail").value(detail));

        assertThat(flags(id)).isEqualTo(flags);
        assertThat(messagesOf(jdbc, id)).hasSize(messages);
        assertThat(events(id)).isEqualTo(events);
    }

    private void assertInvalid(String body) throws Exception {
        UUID id = askingForHelp("+998900001500", NOW.minus(Duration.ofHours(1)));

        send(replyRequest(id, body), StaffRole.MASTER)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        verifyNoInteractions(whatsApp);
    }

    /** The text goes into the JSON as is, so it may carry JSON escapes. */
    private ResultActions reply(UUID id, String text) throws Exception {
        return send(replyRequest(id, "{\"text\": \"" + text + "\"}"), StaffRole.MASTER);
    }

    private static MockHttpServletRequestBuilder replyRequest(UUID id, String body) {
        return post("/conversations/" + id + "/messages")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body);
    }

    private ResultActions send(MockHttpServletRequestBuilder request, StaffRole role) throws Exception {
        return mvc.perform(request.with(jwt().jwt(j -> j.subject(UUID.randomUUID().toString()))
                .authorities(new SimpleGrantedAuthority(role.authority()))));
    }

    private UUID askingForHelp(String phone, @Nullable Instant lastInboundAt) {
        UUID id = conversation(clients, store, jdbc, phone, lastInboundAt);
        jdbc.update("update conversations set human_mode = false, needs_attention = true where id = ?", id);
        return id;
    }

    private Map<String, Object> flags(UUID id) {
        return jdbc.queryForMap("select human_mode, needs_attention from conversations where id = ?", id);
    }

    private List<Map<String, Object>> events(UUID id) {
        return jdbc.queryForList("""
                select type, actor, payload::text as payload
                from events
                where entity_id = ?""", id);
    }

    private static Map<String, Object> modeEvent(String actor) {
        return Map.of(
                "type", "conversation_mode_changed",
                "actor", actor,
                "payload", "{\"human_mode\": true}");
    }
}
