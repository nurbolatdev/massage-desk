package com.massagedesk.api.booking;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.time.OffsetDateTime;
import tools.jackson.databind.annotation.JsonDeserialize;

/** Request to move an appointment. The booked length is kept. */
public record RescheduleAppointmentRequest(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "ISO-8601 with offset; the booked length is kept")
        @NotNull OffsetDateTime start,
        @Schema(description = "true tells the client in WhatsApp about this change when possible; "
                + "missing or null sends nothing")
        @JsonDeserialize(using = StrictBooleanDeserializer.class) Boolean notifyClient) {
}
