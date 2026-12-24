package com.massagedesk.api.ai;

import com.massagedesk.api.ai.AiCallException.Reason;
import java.io.IOException;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.http.HttpTimeoutException;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Sends a conversation to the model in the chat completions format and returns the reply text.
 *
 * <p>Makes one request per call and never retries. Must not be called inside a database
 * transaction: the response can take as long as the read timeout. Neither the conversation nor the
 * API key is put into exceptions, and error response bodies are not read.
 */
class AiClient {

    private final RestClient restClient;
    private final AiProperties api;
    private final JsonMapper json;

    AiClient(RestClient.Builder builder, AiProperties api, JsonMapper json) {
        Objects.requireNonNull(builder, "builder");
        this.api = Objects.requireNonNull(api, "api");
        this.json = Objects.requireNonNull(json, "json");
        if (api.configured()) {
            builder.defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + api.apiKey());
        }
        this.restClient = builder.build();
    }

    boolean configured() {
        return api.configured();
    }

    AiReply complete(List<AiMessage> messages) {
        Objects.requireNonNull(messages, "messages");
        if (messages.isEmpty()) {
            throw new IllegalArgumentException("messages must not be empty");
        }
        if (!api.configured()) {
            throw new AiCallException(Reason.NOT_CONFIGURED, 0);
        }
        byte[] payload = buildPayload(messages);
        ResponseEntity<byte[]> response;
        long startedAt = System.nanoTime();
        try {
            response = restClient.post()
                    .uri(URI.create(api.url()))
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .onStatus(HttpStatusCode::isError, (req, res) -> {
                        int status = res.getStatusCode().value();
                        throw new AiCallException(classifyStatus(status), status);
                    })
                    .toEntity(byte[].class);
        } catch (RestClientException e) {
            throw transportFailure(e, System.nanoTime() - startedAt);
        }
        int status = response.getStatusCode().value();
        if (!response.getStatusCode().is2xxSuccessful()) {
            throw new AiCallException(Reason.INVALID_RESPONSE, status);
        }
        return parseReply(response.getBody(), status);
    }

    private byte[] buildPayload(List<AiMessage> messages) {
        ObjectNode root = json.createObjectNode();
        root.put("model", api.model());
        ArrayNode array = root.putArray("messages");
        for (AiMessage message : messages) {
            ObjectNode item = array.addObject();
            item.put("role", message.role().name().toLowerCase(Locale.ROOT));
            item.put("content", message.content());
        }
        return json.writeValueAsBytes(root);
    }

    private static Reason classifyStatus(int status) {
        if (status == 401 || status == 403) {
            return Reason.UNAUTHORIZED;
        }
        if (status == 429) {
            return Reason.RATE_LIMITED;
        }
        if (status >= 500) {
            return Reason.UNAVAILABLE;
        }
        return Reason.REJECTED;
    }

    private AiCallException transportFailure(RestClientException e, long elapsedNanos) {
        // A stalled response body can surface as a plain IOException, hence the elapsed time check.
        boolean timedOut = elapsedNanos >= api.readTimeout().toNanos();
        boolean ioFailure = false;
        for (Throwable cause = e.getCause(); cause != null; cause = cause.getCause()) {
            timedOut |= cause instanceof HttpTimeoutException
                    || cause instanceof SocketTimeoutException;
            ioFailure |= cause instanceof IOException;
        }
        Reason reason = timedOut
                ? Reason.TIMEOUT
                : ioFailure ? Reason.UNAVAILABLE : Reason.INVALID_RESPONSE;
        // Other client errors may quote parts of the response, so they are not kept as the cause.
        return new AiCallException(reason, 0, e instanceof ResourceAccessException ? e : null);
    }

    private AiReply parseReply(byte @Nullable [] body, int status) {
        if (body == null || body.length == 0) {
            throw new AiCallException(Reason.INVALID_RESPONSE, status);
        }
        JsonNode root;
        try {
            root = json.readTree(body);
        } catch (JacksonException e) {
            // The parser message can quote the response, so it is not kept as the cause.
            throw new AiCallException(Reason.INVALID_RESPONSE, status);
        }
        JsonNode content = root.path("choices").path(0).path("message").path("content");
        if (!content.isString() || content.asString().isBlank()) {
            throw new AiCallException(Reason.INVALID_RESPONSE, status);
        }
        JsonNode usage = root.path("usage");
        return new AiReply(
                content.asString(),
                tokenCount(usage.path("prompt_tokens")),
                tokenCount(usage.path("completion_tokens")));
    }

    private static @Nullable Integer tokenCount(JsonNode node) {
        if (!node.isIntegralNumber() || !node.canConvertToInt() || node.intValue() < 0) {
            return null;
        }
        return node.intValue();
    }
}
