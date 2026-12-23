package com.massagedesk.api.messaging;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** A text the master sends to the client. */
public record SendMessageRequest(
        @NotBlank @Size(max = 4096) @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "surrounding whitespace is removed")
        String text) {
}
