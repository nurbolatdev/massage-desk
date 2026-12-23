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
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Conversations with clients for the master's app. Rules live in the service. */
@Tag(name = "messaging")
@RestController
@RequestMapping("/conversations")
class ConversationsController {

    private final ConversationService conversations;

    ConversationsController(ConversationService conversations) {
        this.conversations = conversations;
    }

    @Operation(summary = "List conversations, the waiting ones first")
    @ApiResponse(responseCode = "200",
            description = "conversations: waiting for the master first, then by the newest message")
    @ApiResponse(responseCode = "400", description = "invalid query parameter",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    List<ConversationResponse> listConversations(
            @Parameter(description = "only conversations that wait (true) or do not wait (false) for the master")
            @RequestParam(required = false) Boolean waiting,
            @Parameter(description = "only conversations answered by the master (true) or by the bot (false)")
            @RequestParam(required = false) Boolean humanMode,
            @Parameter(description = "page size, 1..200") @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @Parameter(description = "rows to skip") @RequestParam(defaultValue = "0") @Min(0) int offset) {
        return conversations.list(waiting, humanMode, limit, offset)
                .stream()
                .map(ConversationResponse::from)
                .toList();
    }

    @Operation(summary = "Number of conversations waiting for the master")
    @ApiResponse(responseCode = "200", description = "conversation counters")
    @GetMapping(value = "/summary", produces = MediaType.APPLICATION_JSON_VALUE)
    ConversationsSummaryResponse getConversationsSummary() {
        return new ConversationsSummaryResponse(conversations.waitingCount());
    }

    @Operation(summary = "One conversation")
    @ApiResponse(responseCode = "200", description = "the conversation")
    @ApiResponse(responseCode = "400", description = "invalid id",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @ApiResponse(responseCode = "404", description = "no such conversation",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @GetMapping(value = "/{id}", produces = MediaType.APPLICATION_JSON_VALUE)
    ConversationResponse getConversation(@PathVariable UUID id) {
        return ConversationResponse.from(conversations.get(id));
    }

    @Operation(summary = "Choose who answers: the master or the bot")
    @ApiResponse(responseCode = "200", description = "the conversation after the change")
    @ApiResponse(responseCode = "400", description = "invalid id or body",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @ApiResponse(responseCode = "404", description = "no such conversation",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @PatchMapping(value = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    ConversationResponse updateConversation(@PathVariable UUID id,
            @Valid @RequestBody UpdateConversationRequest request,
            @Parameter(hidden = true) Authentication authentication) {
        return ConversationResponse.from(
                conversations.changeHumanMode(id, request.humanMode(), StaffActors.of(authentication)));
    }
}
