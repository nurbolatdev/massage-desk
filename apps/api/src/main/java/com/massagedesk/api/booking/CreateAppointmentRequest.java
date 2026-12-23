package com.massagedesk.api.booking;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.time.OffsetDateTime;
import java.util.UUID;
import tools.jackson.databind.annotation.JsonDeserialize;

/** Request to book a service for a client. The end comes from the service length. */
public record CreateAppointmentRequest(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "id of an existing client")
        @NotNull UUID clientId,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "id of an active service")
        @NotNull UUID serviceId,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "ISO-8601 with offset; the end is start plus the service length")
        @NotNull OffsetDateTime start,
        @Schema(description = "true tells the client in WhatsApp about this change when possible; "
                + "missing or null sends nothing")
        @JsonDeserialize(using = StrictBooleanDeserializer.class) Boolean notifyClient) {
}
