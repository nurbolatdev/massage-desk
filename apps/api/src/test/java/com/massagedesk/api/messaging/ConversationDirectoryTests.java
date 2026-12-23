package com.massagedesk.api.messaging;

import static com.massagedesk.api.messaging.OutboundRows.conversation;
import static com.massagedesk.api.schedule.FixedClockConfiguration.NOW;
import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.clients.ClientService;
import com.massagedesk.api.messaging.ConversationDirectory.LastMessage;
import com.massagedesk.api.messaging.ConversationDirectory.Row;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@Transactional
class ConversationDirectoryTests {

    @Autowired
    private ConversationDirectory directory;

    @Autowired
    private ConversationStore store;

    @Autowired
    private ClientService clients;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void clientMessageWaitsOnlyWhenTheBotIsOff() {
        UUID id = newConversation("+998900001401");
        inbound(id, "wamid.dir-1", "Здравствуйте", NOW);

        Row withBot = row(id, true);

        assertThat(withBot.waiting()).isFalse();
        assertThat(withBot.humanMode()).isFalse();
        assertThat(withBot.clientName()).isEqualTo("Aziza");
        assertThat(withBot.clientPhone()).isEqualTo("+998900001401");
        assertThat(withBot.lastInboundAt()).isEqualTo(NOW);
        assertThat(withBot.lastMessage()).isEqualTo(new LastMessage("client", "Здравствуйте", NOW));
        assertThat(row(id, false).waiting()).isTrue();
    }

    @Test
    void humanModeWaitsUntilTheMasterReplies() {
        UUID id = newConversation("+998900001402");
        humanMode(id);
        inbound(id, "wamid.dir-2", "Можно перенести?", NOW.minus(Duration.ofMinutes(5)));

        assertThat(row(id, true).waiting()).isTrue();

        store.addOutbound(id, "master", "Да, конечно", "wamid.dir-3", NOW);

        assertThat(row(id, true).waiting()).isFalse();
        assertThat(row(id, false).waiting()).isFalse();
    }

    @Test
    void conversationThatNeedsAttentionWaitsEvenAfterABotMessage() {
        UUID id = newConversation("+998900001403");
        store.addOutbound(id, "bot", "Передаю мастеру", "wamid.dir-4", NOW);
        needsAttention(id);

        assertThat(row(id, true).waiting()).isTrue();
    }

    @Test
    void humanModeWithoutMessagesDoesNotWait() {
        UUID id = newConversation("+998900001404");
        humanMode(id);

        Row row = row(id, false);

        assertThat(row.waiting()).isFalse();
        assertThat(row.humanMode()).isTrue();
        assertThat(row.lastInboundAt()).isNull();
        assertThat(row.lastMessage()).isNull();
    }

    @Test
    void waitingCountGrowsByTheNumberOfWaitingConversations() {
        long withBotBefore = directory.waitingCount(true);
        long withoutBotBefore = directory.waitingCount(false);
        UUID flagged = newConversation("+998900001405");
        needsAttention(flagged);
        UUID human = newConversation("+998900001406");
        humanMode(human);
        inbound(human, "wamid.dir-5", "Алло", NOW);
        UUID plain = newConversation("+998900001407");
        inbound(plain, "wamid.dir-6", "Привет", NOW);

        assertThat(directory.waitingCount(true)).isEqualTo(withBotBefore + 2);
        assertThat(directory.waitingCount(false)).isEqualTo(withoutBotBefore + 3);
    }

    @Test
    void waitingGoesFirstThenTheFreshestAndEmptyConversationsLast() {
        UUID empty = newConversation("+998900001408");
        UUID olderQuiet = newConversation("+998900001409");
        inbound(olderQuiet, "wamid.dir-7", "Раньше", NOW.minus(Duration.ofHours(2)));
        UUID freshQuiet = newConversation("+998900001410");
        inbound(freshQuiet, "wamid.dir-8", "Только что", NOW);
        UUID oldWaiting = newConversation("+998900001411");
        humanMode(oldWaiting);
        inbound(oldWaiting, "wamid.dir-9", "Жду", NOW.minus(Duration.ofDays(2)));
        List<UUID> own = List.of(empty, olderQuiet, freshQuiet, oldWaiting);

        List<UUID> ordered = directory.page(true, 200, 0).stream()
                .map(Row::id)
                .filter(own::contains)
                .toList();

        assertThat(ordered).containsExactly(oldWaiting, freshQuiet, olderQuiet, empty);
    }

    @Test
    void pageAppliesLimitAndOffset() {
        UUID first = newConversation("+998900001412");
        inbound(first, "wamid.dir-10", "Раз", NOW);
        UUID second = newConversation("+998900001413");
        inbound(second, "wamid.dir-11", "Два", NOW.minus(Duration.ofMinutes(1)));

        List<Row> all = directory.page(true, 200, 0);

        assertThat(directory.page(true, 1, 0)).containsExactly(all.get(0));
        assertThat(directory.page(true, 1, 1)).containsExactly(all.get(1));
    }

    @Test
    void previewKeepsTheFirst200CharactersAndStaysNullWithoutText() {
        UUID longText = newConversation("+998900001414");
        inbound(longText, "wamid.dir-12", "я".repeat(250), NOW);
        UUID media = newConversation("+998900001415");
        inbound(media, "wamid.dir-13", null, NOW);

        assertThat(row(longText, true).lastMessage().preview()).isEqualTo("я".repeat(200));
        assertThat(row(media, true).lastMessage()).isEqualTo(new LastMessage("client", null, NOW));
    }

    @Test
    void messagesOfTheSameMomentAreTakenByTheGreaterId() {
        UUID id = newConversation("+998900001416");
        store.addOutbound(id, "bot", "Больший id", "wamid.dir-14", NOW);
        store.addOutbound(id, "bot", "Меньший id", "wamid.dir-15", NOW);
        messageId("wamid.dir-14", UUID.fromString("ffffffff-0000-0000-0000-000000000000"));
        messageId("wamid.dir-15", UUID.fromString("00000000-0000-0000-0000-000000000001"));

        assertThat(row(id, true).lastMessage().preview()).isEqualTo("Больший id");
    }

    @Test
    void byIdIsEmptyForAnUnknownConversation() {
        assertThat(directory.byId(UUID.randomUUID(), true)).isEmpty();
    }

    private UUID newConversation(String phone) {
        return conversation(clients, store, jdbc, phone, null);
    }

    private void inbound(UUID conversationId, String waMessageId, String body, Instant at) {
        store.addInbound(conversationId, waMessageId, body, at);
        store.touchInbound(conversationId, at);
    }

    private void humanMode(UUID conversationId) {
        jdbc.update("update conversations set human_mode = true where id = ?", conversationId);
    }

    private void needsAttention(UUID conversationId) {
        jdbc.update("update conversations set needs_attention = true where id = ?", conversationId);
    }

    private void messageId(String waMessageId, UUID id) {
        jdbc.update("update messages set id = ? where wa_message_id = ?", id, waMessageId);
    }

    private Row row(UUID id, boolean botEnabled) {
        return directory.byId(id, botEnabled).orElseThrow();
    }
}
