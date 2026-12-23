package com.massagedesk.api.messaging;

import java.util.Objects;

/** A conversation command was refused. The reason tells the caller which rule applied. */
public class ConversationException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    /** Why a conversation command was refused. */
    public enum Reason {
        CONVERSATION_NOT_FOUND,
        REPLY_WINDOW_CLOSED,
        MESSAGE_NOT_SENT
    }

    private final Reason reason;

    public ConversationException(Reason reason, String message) {
        super(message);
        this.reason = Objects.requireNonNull(reason, "reason");
    }

    public ConversationException(Reason reason, String message, Throwable cause) {
        super(message, cause);
        this.reason = Objects.requireNonNull(reason, "reason");
    }

    public Reason reason() {
        return reason;
    }
}
