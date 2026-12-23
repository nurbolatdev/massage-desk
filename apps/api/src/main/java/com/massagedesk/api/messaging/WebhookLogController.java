package com.massagedesk.api.messaging;

import com.massagedesk.api.errors.ApiProblem;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Webhook delivery log for the admin. */
@Tag(name = "admin")
@RestController
@RequestMapping("/admin/webhook-deliveries")
class WebhookLogController {

    private final WebhookLogService log;

    WebhookLogController(WebhookLogService log) {
        this.log = log;
    }

    @Operation(summary = "Webhook deliveries, the newest first")
    @ApiResponse(responseCode = "200", description = "deliveries in the reverse order of arrival")
    @ApiResponse(responseCode = "400", description = "invalid query parameter",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    List<WebhookDeliveryResponse> listWebhookDeliveries(
            @Parameter(description = "only deliveries with this status",
                    schema = @Schema(allowableValues = {"received", "processed", "duplicate", "rejected", "failed"}))
            @RequestParam(required = false)
            @Pattern(regexp = "^(received|processed|duplicate|rejected|failed)$") String status,
            @Parameter(description = "id of the oldest delivery already loaded; older deliveries are returned")
            @RequestParam(required = false) UUID before,
            @Parameter(description = "page size, 1..200") @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit) {
        return log.list(status, before, limit)
                .stream()
                .map(WebhookDeliveryResponse::from)
                .toList();
    }
}
