package com.massagedesk.api.messaging;

import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Messages of a conversation as the master's app sees them. */
@Service
class ConversationMessages {

    /** A message together with the master's time zone. */
    record MessageView(MessageDirectory.Row row, ZoneId zone) {
    }

    private final ConversationService conversations;

    private final MessageDirectory directory;

    ConversationMessages(ConversationService conversations, MessageDirectory directory) {
        this.conversations = conversations;
        this.directory = directory;
    }

    @Transactional(readOnly = true)
    List<MessageView> history(UUID conversationId, @Nullable UUID before, int limit) {
        ZoneId zone = conversations.get(conversationId).zone();
        return directory.page(conversationId, before, limit)
                .stream()
                .map(row -> new MessageView(row, zone))
                .toList();
    }
}
