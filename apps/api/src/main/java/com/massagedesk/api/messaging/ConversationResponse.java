package com.massagedesk.api.messaging;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.UUID;

/** A conversation with a client, times in the master's UTC offset. */
public record ConversationResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) UUID id,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) UUID clientId,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"string", "null"},
                description = "null when the client has no name")
        String clientName,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String clientPhone,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "true when the master answers and the bot stays silent")
        boolean humanMode,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "the client waits for the master's reply")
        boolean waiting,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"string", "null"},
                description = "free-text replies are possible before this moment; "
                        + "null when the client has not written")
        OffsetDateTime windowClosesAt,
        @JsonInclude(JsonInclude.Include.NON_NULL)
        @Schema(requiredMode = Schema.RequiredMode.NOT_REQUIRED,
                description = "absent when the conversation has no messages")
        LastMessage lastMessage) {

    /** The newest message of the conversation. */
    public record LastMessage(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, allowableValues = {"client", "bot", "master"})
            String author,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"string", "null"},
                    description = "first 200 characters; null for media and templates")
            String preview,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "ISO-8601 with the master's UTC offset")
            OffsetDateTime at) {
    }

    static ConversationResponse from(ConversationService.ConversationView view) {
        ConversationDirectory.Row row = view.row();
        ZoneId zone = view.zone();
        Instant lastInboundAt = row.lastInboundAt();
        ConversationDirectory.LastMessage last = row.lastMessage();
        return new ConversationResponse(
                row.id(),
                row.clientId(),
                row.clientName(),
                row.clientPhone(),
                row.humanMode(),
                row.waiting(),
                lastInboundAt == null ? null : local(lastInboundAt.plus(WhatsAppWindow.LENGTH), zone),
                last == null ? null : new LastMessage(last.author(), last.preview(), local(last.at(), zone)));
    }

    private static OffsetDateTime local(Instant instant, ZoneId zone) {
        return instant.atZone(zone).toOffsetDateTime();
    }
}
