package com.massagedesk.api.messaging;

import static com.massagedesk.api.messaging.OutboundRows.conversation;
import static com.massagedesk.api.messaging.OutboundRows.conversationRow;
import static com.massagedesk.api.messaging.OutboundRows.count;
import static com.massagedesk.api.messaging.OutboundRows.deleteByPhoneLike;
import static com.massagedesk.api.messaging.OutboundRows.messagesOf;
import static com.massagedesk.api.messaging.TestOutboundMessages.MESSAGES_URL;
import static com.massagedesk.api.messaging.TestOutboundMessages.accepted;
import static com.massagedesk.api.schedule.FixedClockConfiguration.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.clients.ClientService;
import com.massagedesk.api.events.EventActor;
import com.massagedesk.api.messaging.OutboundMessage.Text;
import com.massagedesk.api.messaging.OutboundMessages.Author;
import com.massagedesk.api.messaging.OutboundMessages.Sent;
import com.massagedesk.api.messaging.OutboundRows.MessageRow;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
class OutboundToClientTests {

    @Autowired
    private OutboundMessages contextOutbound;

    @Autowired
    private ConversationStore store;

    @Autowired
    private ClientService clients;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private JdbcClient jdbcClient;

    @Autowired
    private Clock clock;

    @Autowired
    private JsonMapper json;

    @Autowired
    private PlatformTransactionManager txManager;

    private MockRestServiceServer server;
    private OutboundMessages outbound;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        outbound = TestOutboundMessages.create(jdbcClient, builder, json, clock);
    }

    @BeforeEach
    @AfterEach
    void cleanUp() {
        deleteByPhoneLike(jdbc, "+99890000116_");
    }

    @Test
    void sendsWithinWindowAndStoresMessage() {
        UUID id = conversation(clients, store, jdbc, "+998900001161", NOW.minus(Duration.ofHours(1)));
        server.expect(requestTo(MESSAGES_URL))
                .andExpect(method(POST))
                .andRespond(withSuccess(accepted("wamid.client-1"), APPLICATION_JSON));

        Sent sent = outbound.sendToClient(clientOf(id), Author.BOT, new Text("Вы записаны"));

        assertThat(messagesOf(jdbc, id)).containsExactly(new MessageRow(
                sent.messageId(), id, "out", "bot", "Вы записаны", "wamid.client-1", NOW));
        server.verify();
    }

    @Test
    void clientWithoutConversationIsOutsideTheWindowAndGetsNone() {
        UUID clientId = clients.findOrCreate("+998900001162", "Aziza", EventActor.MASTER);
        long messagesBefore = count(jdbc, "messages");
        long conversationsBefore = count(jdbc, "conversations");

        assertThatThrownBy(() -> outbound.sendToClient(clientId, Author.BOT, new Text("Кому?")))
                .isInstanceOf(OutsideWindowException.class);

        assertThat(count(jdbc, "conversations")).isEqualTo(conversationsBefore);
        assertThat(count(jdbc, "messages")).isEqualTo(messagesBefore);
        server.verify();
    }

    @Test
    void closedWindowStoresNothing() {
        UUID id = conversation(clients, store, jdbc, "+998900001163", NOW.minus(Duration.ofHours(25)));

        assertThatThrownBy(() -> outbound.sendToClient(clientOf(id), Author.BOT, new Text("Поздно")))
                .isInstanceOf(OutsideWindowException.class);

        assertThat(messagesOf(jdbc, id)).isEmpty();
        server.verify();
    }

    @Test
    void refusesToRunInsideATransaction() {
        UUID id = conversation(clients, store, jdbc, "+998900001164", NOW.minus(Duration.ofHours(1)));
        UUID clientId = clientOf(id);
        TransactionTemplate tx = new TransactionTemplate(txManager);

        assertThatThrownBy(() -> tx.execute(
                        status -> outbound.sendToClient(clientId, Author.BOT, new Text("В транзакции"))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("send must not be called inside a database transaction");

        assertThat(messagesOf(jdbc, id)).isEmpty();
        server.verify();
    }

    @Test
    void enabledOnlyWhenSendingIsConfigured() {
        assertThat(contextOutbound.enabled()).isFalse();
        assertThat(outbound.enabled()).isTrue();
    }

    private UUID clientOf(UUID conversationId) {
        return conversationRow(jdbc, conversationId).clientId();
    }
}
