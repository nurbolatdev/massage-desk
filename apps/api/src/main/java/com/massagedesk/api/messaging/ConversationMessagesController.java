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
import java.util.List;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Messages of one conversation for the master's app. */
@Tag(name = "messaging")
@RestController
@RequestMapping("/conversations/{id}/messages")
class ConversationMessagesController {

    private final ConversationMessages messages;

    ConversationMessagesController(ConversationMessages messages) {
        this.messages = messages;
    }

    @Operation(summary = "Messages of a conversation, the newest first")
    @ApiResponse(responseCode = "200", description = "messages in the reverse order of arrival")
    @ApiResponse(responseCode = "400", description = "invalid id or query parameter",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @ApiResponse(responseCode = "404", description = "no such conversation",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    List<MessageResponse> listMessages(
            @PathVariable UUID id,
            @Parameter(description = "id of the oldest message already loaded; older messages are returned")
            @RequestParam(required = false) UUID before,
            @Parameter(description = "page size, 1..200") @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit) {
        return messages.history(id, before, limit)
                .stream()
                .map(MessageResponse::from)
                .toList();
    }
}
