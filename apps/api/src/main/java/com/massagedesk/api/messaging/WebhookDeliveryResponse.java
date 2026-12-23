package com.massagedesk.api.messaging;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.OffsetDateTime;
import java.util.UUID;

/** One webhook delivery without its content, the time in the master's UTC offset. */
public record WebhookDeliveryResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) UUID id,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                allowableValues = {"message", "status", "other", "unknown"})
        String kind,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"string", "null"},
                description = "type of the first message or status; null for other and unknown, "
                        + "and when the value is not a type code")
        String detail,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) boolean signatureValid,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                allowableValues = {"received", "processed", "duplicate", "rejected", "failed"})
        String status,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"string", "null"},
                description = "error code or exception class name; null when there was no error")
        String error,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "ISO-8601 with the master's UTC offset")
        OffsetDateTime receivedAt,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"integer", "null"},
                description = "approximate processing time; null when the delivery was not processed")
        Long durationMs) {

    static WebhookDeliveryResponse from(WebhookLogService.DeliveryView view) {
        WebhookLogDirectory.Row row = view.row();
        return new WebhookDeliveryResponse(
                row.id(),
                row.kind(),
                row.detail(),
                row.signatureValid(),
                row.status(),
                row.error(),
                row.receivedAt().atZone(view.zone()).toOffsetDateTime(),
                row.durationMs());
    }
}
