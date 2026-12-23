package com.massagedesk.api.messaging;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

/** Who answers in a conversation. */
public record UpdateConversationRequest(
        @NotNull @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "true: the master answers and the bot stays silent; false: the bot answers")
        Boolean humanMode) {
}
