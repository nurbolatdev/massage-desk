package com.massagedesk.api.messaging;

import com.massagedesk.api.events.EventActor;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Messages of a conversation as the master's app sees them. */
@Service
class ConversationMessages {

    /** A message together with the master's time zone. */
    record MessageView(MessageDirectory.Row row, ZoneId zone) {
    }

    private static final Logger log = LoggerFactory.getLogger(ConversationMessages.class);

    private final ConversationService conversations;

    private final MessageDirectory directory;

    private final OutboundMessages outbound;

    ConversationMessages(ConversationService conversations, MessageDirectory directory, OutboundMessages outbound) {
        this.conversations = conversations;
        this.directory = directory;
        this.outbound = outbound;
    }

    @Transactional(readOnly = true)
    List<MessageView> history(UUID conversationId, @Nullable UUID before, int limit) {
        ZoneId zone = conversations.get(conversationId).zone();
        return directory.page(conversationId, before, limit)
                .stream()
                .map(row -> new MessageView(row, zone))
                .toList();
    }

    /**
     * Sends the text as the master and takes the conversation over once WhatsApp accepted it; a failed
     * send changes nothing. Not transactional on purpose: {@link OutboundMessages#send} refuses to run
     * inside a transaction, so no connection or row lock is held during the HTTP request.
     */
    MessageView reply(UUID conversationId, String text, EventActor actor) {
        ZoneId zone = conversations.get(conversationId).zone();
        OutboundMessages.Sent sent = sendAsMaster(conversationId, text);
        conversations.takeOver(conversationId, actor);
        return new MessageView(directory.byId(sent.messageId()).orElseThrow(), zone);
    }

    private OutboundMessages.Sent sendAsMaster(UUID conversationId, String text) {
        try {
            return outbound.send(conversationId, OutboundMessages.Author.MASTER, new OutboundMessage.Text(text));
        } catch (OutsideWindowException e) {
            throw new ConversationException(ConversationException.Reason.REPLY_WINDOW_CLOSED,
                    "the 24-hour reply window is closed", e);
        } catch (WhatsAppSendException e) {
            log.warn("Master reply not sent: {}", e.getMessage());
            throw new ConversationException(ConversationException.Reason.MESSAGE_NOT_SENT,
                    "WhatsApp did not accept the message", e);
        }
    }
}
