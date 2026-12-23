package com.massagedesk.api.messaging;

import java.util.Objects;

/** A conversation command was refused. The reason tells the caller which rule applied. */
public class ConversationException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    /** Why a conversation command was refused. */
    public enum Reason {
        CONVERSATION_NOT_FOUND
    }

    private final Reason reason;

    public ConversationException(Reason reason, String message) {
        super(message);
        this.reason = Objects.requireNonNull(reason, "reason");
    }

    public Reason reason() {
        return reason;
    }
}
