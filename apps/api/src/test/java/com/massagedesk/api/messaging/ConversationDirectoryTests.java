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

        store.addOutbound(id, "master", "Да, конечно", "wamid.dir-3", NOW, store.nextSeq());

        assertThat(row(id, true).waiting()).isFalse();
        assertThat(row(id, false).waiting()).isFalse();
    }

    @Test
    void clientMessageDeliveredAfterTheReplyStillWaits() {
        UUID id = newConversation("+998900001417");
        humanMode(id);
        inbound(id, "wamid.dir-16", "Вы тут?", NOW.minus(Duration.ofMinutes(10)));
        store.addOutbound(id, "master", "Да", "wamid.dir-17", NOW, store.nextSeq());
        Instant writtenAt = NOW.minus(Duration.ofMinutes(5));

        inbound(id, "wamid.dir-18", "Тогда в пять", writtenAt);

        Row row = row(id, true);
        assertThat(row.waiting()).isTrue();
        assertThat(row.lastMessage()).isEqualTo(new LastMessage("client", "Тогда в пять", writtenAt));
    }

    @Test
    void conversationThatNeedsAttentionWaitsEvenAfterABotMessage() {
        UUID id = newConversation("+998900001403");
        store.addOutbound(id, "bot", "Передаю мастеру", "wamid.dir-4", NOW, store.nextSeq());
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

        List<UUID> ordered = directory.page(true, null, null, 200, 0).stream()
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

        List<Row> all = directory.page(true, null, null, 200, 0);

        assertThat(directory.page(true, null, null, 1, 0)).containsExactly(all.get(0));
        assertThat(directory.page(true, null, null, 1, 1)).containsExactly(all.get(1));
    }

    @Test
    void waitingFilterSeparatesTheWaitingFromTheRest() {
        UUID waiting = newConversation("+998900001441");
        needsAttention(waiting);
        UUID quiet = newConversation("+998900001442");
        inbound(quiet, "wamid.dir-41", "Привет", NOW);
        List<UUID> own = List.of(waiting, quiet);

        assertThat(filtered(true, true, null, own)).containsExactly(waiting);
        assertThat(filtered(true, false, null, own)).containsExactly(quiet);
    }

    @Test
    void waitingFilterFollowsTheBotSwitch() {
        UUID id = newConversation("+998900001443");
        inbound(id, "wamid.dir-43", "Привет", NOW);
        List<UUID> own = List.of(id);

        assertThat(filtered(true, true, null, own)).isEmpty();
        assertThat(filtered(false, true, null, own)).containsExactly(id);
    }

    @Test
    void humanModeFilterKeepsWaitingAndAnsweredConversationsAndCombinesWithWaiting() {
        UUID waiting = newConversation("+998900001444");
        humanMode(waiting);
        inbound(waiting, "wamid.dir-44", "Жду", NOW);
        UUID answered = newConversation("+998900001445");
        humanMode(answered);
        UUID flaggedBot = newConversation("+998900001446");
        needsAttention(flaggedBot);
        List<UUID> own = List.of(waiting, answered, flaggedBot);

        assertThat(filtered(true, null, true, own)).containsExactly(waiting, answered);
        assertThat(filtered(true, null, false, own)).containsExactly(flaggedBot);
        assertThat(filtered(true, true, true, own)).containsExactly(waiting);
        assertThat(filtered(true, false, true, own)).containsExactly(answered);
        assertThat(filtered(true, false, false, own)).isEmpty();
    }

    @Test
    void filterIsAppliedBeforeLimitAndOffset() {
        UUID first = newConversation("+998900001447");
        humanMode(first);
        inbound(first, "wamid.dir-47", "Раз", NOW);
        UUID second = newConversation("+998900001448");
        humanMode(second);
        inbound(second, "wamid.dir-48", "Два", NOW.minus(Duration.ofMinutes(1)));
        UUID bot = newConversation("+998900001449");
        needsAttention(bot);

        List<Row> all = directory.page(true, null, true, 200, 0);

        assertThat(all).extracting(Row::id).contains(first, second).doesNotContain(bot);
        assertThat(directory.page(true, null, true, 1, 0)).containsExactly(all.get(0));
        assertThat(directory.page(true, null, true, 1, 1)).containsExactly(all.get(1));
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
    void messagesOfTheSameMomentAreTakenByTheOrderOfArrival() {
        UUID id = newConversation("+998900001416");
        store.addOutbound(id, "bot", "Раньше", "wamid.dir-14", NOW, store.nextSeq());
        store.addOutbound(id, "bot", "Позже", "wamid.dir-15", NOW, store.nextSeq());
        messageId("wamid.dir-14", UUID.fromString("ffffffff-0000-0000-0000-000000000000"));
        messageId("wamid.dir-15", UUID.fromString("00000000-0000-0000-0000-000000000001"));

        assertThat(row(id, true).lastMessage().preview()).isEqualTo("Позже");
    }

    @Test
    void byIdIsEmptyForAnUnknownConversation() {
        assertThat(directory.byId(UUID.randomUUID(), true)).isEmpty();
    }

    private List<UUID> filtered(boolean botEnabled, Boolean waiting, Boolean humanMode, List<UUID> own) {
        return directory.page(botEnabled, waiting, humanMode, 200, 0).stream()
                .map(Row::id)
                .filter(own::contains)
                .toList();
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
