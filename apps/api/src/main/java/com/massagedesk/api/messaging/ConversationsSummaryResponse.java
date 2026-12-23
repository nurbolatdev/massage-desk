package com.massagedesk.api.messaging;

import io.swagger.v3.oas.annotations.media.Schema;

/** Counters of the conversations. */
public record ConversationsSummaryResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "conversations where the client waits for the master's reply")
        long waiting) {
}
