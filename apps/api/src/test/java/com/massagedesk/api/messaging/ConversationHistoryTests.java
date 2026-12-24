package com.massagedesk.api.messaging;

import static com.massagedesk.api.messaging.OutboundRows.conversation;
import static com.massagedesk.api.schedule.FixedClockConfiguration.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.clients.ClientService;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.security.StaffRole;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@Transactional
class ConversationHistoryTests {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ConversationStore store;

    @Autowired
    private ClientService clients;

    @Autowired
    private MessageDeliveryStore deliveries;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void returnsMessagesNewestFirstWithTimesInTheMastersOffset() throws Exception {
        UUID id = newConversation("+998900001441");
        inbound(id, "wamid.hist-1", "Здравствуйте", NOW.minus(Duration.ofMinutes(3)));
        outbound(id, "bot", "На какое время?", "wamid.hist-2", NOW.minus(Duration.ofMinutes(2)));
        outbound(id, "master", "Приходите в пять", "wamid.hist-3", NOW.minus(Duration.ofMinutes(1)));

        List<Map<String, Object>> found = history(id, "");

        assertThat(found).extracting(m -> m.get("author")).containsExactly("master", "bot", "client");
        assertThat(found).extracting(m -> m.get("text"))
                .containsExactly("Приходите в пять", "На какое время?", "Здравствуйте");
        assertThat(found).extracting(m -> (String) m.get("at")).allMatch(at -> at.endsWith("+05:00"));
        assertThat(found).extracting(m -> instant(m.get("at"))).containsExactly(
                NOW.minus(Duration.ofMinutes(1)),
                NOW.minus(Duration.ofMinutes(2)),
                NOW.minus(Duration.ofMinutes(3)));
    }

    @Test
    void messageWithoutTextHasANullTextAndALongTextIsWhole() throws Exception {
        UUID id = newConversation("+998900001442");
        inbound(id, "wamid.hist-4", "я".repeat(4096), NOW.minus(Duration.ofMinutes(1)));
        inbound(id, "wamid.hist-5", null, NOW);

        List<Map<String, Object>> found = history(id, "");

        assertThat(found.getFirst()).containsEntry("text", null);
        assertThat(found.getLast()).containsEntry("text", "я".repeat(4096));
    }

    @Test
    void cursorPagesThroughTheHistoryWithoutRepeats() throws Exception {
        UUID id = newConversation("+998900001443");
        for (int i = 1; i <= 5; i++) {
            inbound(id, "wamid.hist-page-" + i, "Сообщение " + i, NOW.minus(Duration.ofMinutes(10 - i)));
        }

        List<Map<String, Object>> first = history(id, "?limit=2");
        inbound(id, "wamid.hist-page-6", "Новое", NOW);
        List<Map<String, Object>> second = history(id, "?limit=2&before=" + first.getLast().get("id"));
        List<Map<String, Object>> third = history(id, "?limit=2&before=" + second.getLast().get("id"));

        assertThat(first).extracting(m -> m.get("text")).containsExactly("Сообщение 5", "Сообщение 4");
        assertThat(second).extracting(m -> m.get("text")).containsExactly("Сообщение 3", "Сообщение 2");
        assertThat(third).extracting(m -> m.get("text")).containsExactly("Сообщение 1");
    }

    @Test
    void messageDeliveredLateComesFirstAlthoughItsTimeIsEarlier() throws Exception {
        UUID id = newConversation("+998900001444");
        outbound(id, "master", "Да", "wamid.hist-6", NOW);
        inbound(id, "wamid.hist-7", "Тогда в пять", NOW.minus(Duration.ofMinutes(5)));

        assertThat(history(id, "")).extracting(m -> m.get("text")).containsExactly("Тогда в пять", "Да");
    }

    @Test
    void neverShowsOrPagesByAnotherConversation() throws Exception {
        UUID id = newConversation("+998900001445");
        inbound(id, "wamid.hist-8", "Моё", NOW);
        UUID other = newConversation("+998900001446");
        inbound(other, "wamid.hist-9", "Чужое", NOW);
        Object foreign = history(other, "").getFirst().get("id");

        assertThat(history(id, "")).extracting(m -> m.get("text")).containsExactly("Моё");
        assertThat(history(id, "?before=" + foreign)).isEmpty();
        assertThat(history(id, "?before=" + UUID.randomUUID())).isEmpty();
    }

    @Test
    void conversationWithoutMessagesHasAnEmptyHistory() throws Exception {
        UUID id = newConversation("+998900001447");

        assertThat(history(id, "")).isEmpty();
    }

    @Test
    void newestMessageMatchesTheLastMessageOfTheConversation() throws Exception {
        UUID id = newConversation("+998900001448");
        outbound(id, "bot", "Здравствуйте", "wamid.hist-10", NOW);
        inbound(id, "wamid.hist-11", "Добрый день", NOW.minus(Duration.ofMinutes(1)));

        Map<String, Object> newest = history(id, "").getFirst();
        Map<String, Object> last = JsonPath.read(body("/conversations/" + id), "$.lastMessage");

        assertThat(newest)
                .containsEntry("author", last.get("author"))
                .containsEntry("at", last.get("at"));
    }

    @Test
    void marksAMessageThatWasNotDelivered() throws Exception {
        UUID id = newConversation("+998900001450");
        outbound(id, "master", "Да", "wamid.hist-failed", NOW);
        deliveries.save("wamid.hist-failed", "failed", 131026, NOW);

        assertThat(history(id, "").getFirst()).containsEntry("deliveryFailed", true);
    }

    @ParameterizedTest
    @ValueSource(strings = {"sent", "delivered", "read"})
    void otherStatusesDoNotMarkAMessage(String deliveryStatus) throws Exception {
        UUID id = newConversation("+998900001451");
        outbound(id, "bot", "Да", "wamid.hist-status", NOW);
        deliveries.save("wamid.hist-status", deliveryStatus, null, NOW);

        assertThat(history(id, "").getFirst()).containsEntry("deliveryFailed", false);
    }

    @Test
    void messageWithoutAStatusAndAClientMessageAreNotMarked() throws Exception {
        UUID id = newConversation("+998900001452");
        inbound(id, "wamid.hist-client", "Здравствуйте", NOW.minus(Duration.ofMinutes(1)));
        outbound(id, "master", "Да", "wamid.hist-silent", NOW);
        deliveries.save("wamid.hist-client", "failed", 131026, NOW);

        assertThat(history(id, "")).hasSize(2)
                .allSatisfy(m -> assertThat(m).containsEntry("deliveryFailed", false));
    }

    @Test
    void statusStoredBeforeItsMessageStillMarksIt() throws Exception {
        UUID id = newConversation("+998900001453");
        deliveries.save("wamid.hist-early", "failed", null, NOW);
        outbound(id, "bot", "Да", "wamid.hist-early", NOW);

        assertThat(history(id, "").getFirst()).containsEntry("deliveryFailed", true);
    }

    @Test
    void statusOfAnUnknownMessageMarksNothing() throws Exception {
        UUID id = newConversation("+998900001454");
        outbound(id, "master", "Да", "wamid.hist-own", NOW);
        deliveries.save("wamid.hist-unknown", "failed", 131026, NOW);

        assertThat(history(id, "")).singleElement()
                .satisfies(m -> assertThat(m).containsEntry("deliveryFailed", false));
    }

    @Test
    void cursorPagesThroughMessagesWithStatusesWithoutRepeatsOrGaps() throws Exception {
        UUID id = newConversation("+998900001455");
        for (int i = 1; i <= 5; i++) {
            outbound(id, "master", "Ответ " + i, "wamid.hist-paged-" + i, NOW);
        }
        deliveries.save("wamid.hist-paged-2", "read", null, NOW);
        deliveries.save("wamid.hist-paged-3", "failed", 131026, NOW);
        deliveries.save("wamid.hist-paged-4", "delivered", null, NOW);

        List<Map<String, Object>> first = history(id, "?limit=2");
        List<Map<String, Object>> second = history(id, "?limit=2&before=" + first.getLast().get("id"));
        List<Map<String, Object>> third = history(id, "?limit=2&before=" + second.getLast().get("id"));

        assertThat(first).extracting(m -> m.get("text")).containsExactly("Ответ 5", "Ответ 4");
        assertThat(second).extracting(m -> m.get("text")).containsExactly("Ответ 3", "Ответ 2");
        assertThat(third).extracting(m -> m.get("text")).containsExactly("Ответ 1");
        assertThat(second).extracting(m -> m.get("deliveryFailed")).containsExactly(true, false);
    }

    @ParameterizedTest
    @ValueSource(strings = {"limit=0", "limit=201", "before=abc"})
    void invalidQueryIsBadRequest(String query) throws Exception {
        UUID id = newConversation("+998900001449");

        send(get("/conversations/" + id + "/messages?" + query))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith("application/problem+json"))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    void unknownConversationIsNotFound() throws Exception {
        send(get("/conversations/" + UUID.randomUUID() + "/messages"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("CONVERSATION_NOT_FOUND"));
    }

    private ResultActions send(MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request.with(jwt().jwt(j -> j.subject(UUID.randomUUID().toString()))
                .authorities(new SimpleGrantedAuthority(StaffRole.MASTER.authority()))));
    }

    private String body(String path) throws Exception {
        return send(get(path)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    private List<Map<String, Object>> history(UUID id, String query) throws Exception {
        return JsonPath.read(body("/conversations/" + id + "/messages" + query), "$");
    }

    private static Instant instant(Object at) {
        return OffsetDateTime.parse((String) at).toInstant();
    }

    private UUID newConversation(String phone) {
        return conversation(clients, store, jdbc, phone, null);
    }

    private void inbound(UUID conversationId, String waMessageId, String body, Instant at) {
        store.addInbound(conversationId, waMessageId, body, at);
        store.touchInbound(conversationId, at);
    }

    private void outbound(UUID conversationId, String author, String body, String waMessageId, Instant at) {
        store.addOutbound(conversationId, author, body, waMessageId, at, store.nextSeq());
    }
}
