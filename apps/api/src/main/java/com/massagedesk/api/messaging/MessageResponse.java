package com.massagedesk.api.messaging;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.OffsetDateTime;
import java.util.UUID;

/** One message of a conversation, the time in the master's UTC offset. */
public record MessageResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) UUID id,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, allowableValues = {"client", "bot", "master"})
        String author,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"string", "null"},
                description = "null for media and templates")
        String text,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "ISO-8601 with the master's UTC offset")
        OffsetDateTime at,
        @Schema(requiredMode = Schema.RequiredMode.NOT_REQUIRED,
                description = "true when WhatsApp reported that the message was not delivered; "
                        + "false means no such report, it does not confirm delivery")
        boolean deliveryFailed) {

    static MessageResponse from(ConversationMessages.MessageView view) {
        MessageDirectory.Row row = view.row();
        return new MessageResponse(
                row.id(),
                row.author(),
                row.text(),
                row.at().atZone(view.zone()).toOffsetDateTime(),
                row.deliveryFailed());
    }
}
