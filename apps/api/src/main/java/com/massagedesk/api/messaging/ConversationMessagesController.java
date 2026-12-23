package com.massagedesk.api.messaging;

import com.massagedesk.api.errors.ApiProblem;
import com.massagedesk.api.security.StaffActors;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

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

    @Operation(summary = "Reply to the client as the master; the bot stops answering")
    @ApiResponse(responseCode = "201", description = "the sent message")
    @ApiResponse(responseCode = "400", description = "invalid id or text",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @ApiResponse(responseCode = "404", description = "no such conversation",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @ApiResponse(responseCode = "409", description = "the 24-hour reply window is closed",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @ApiResponse(responseCode = "502", description = "WhatsApp did not accept the message",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    MessageResponse sendMessage(@PathVariable UUID id,
            @Valid @RequestBody SendMessageRequest request,
            @Parameter(hidden = true) Authentication authentication) {
        String text = request.text().strip();
        // PostgreSQL cannot store NUL: the client would get a message that is missing from the history.
        if (text.isEmpty() || text.indexOf('\0') >= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "text must not be blank or contain a NUL character");
        }
        return MessageResponse.from(messages.reply(id, text, StaffActors.of(authentication)));
    }
}
