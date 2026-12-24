package com.massagedesk.api.ai;

import java.util.Objects;

/** One message of the conversation sent to the model. */
record AiMessage(Role role, String content) {

    enum Role {
        SYSTEM,
        USER,
        ASSISTANT
    }

    AiMessage {
        Objects.requireNonNull(role, "role");
        if (content == null || content.isBlank()) {
            throw new IllegalArgumentException("message content must not be empty");
        }
    }
}
