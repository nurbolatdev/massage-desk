package com.massagedesk.api.messaging;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

/**
 * Reads client messages and delivery statuses from a WhatsApp Cloud API webhook payload.
 * Tolerant: a malformed message or status is skipped, not the delivery;
 * reactions are ignored; body is kept for text and for reply titles.
 */
final class WebhookPayload {

    static final Set<String> STORED_TYPES = Set.of(
            "text",
            "image",
            "audio",
            "video",
            "document",
            "sticker",
            "location",
            "contacts",
            "interactive",
            "button",
            "unsupported");

    static final int MAX_NAME_LENGTH = 100;
    static final int MAX_REPLY_ID_LENGTH = 256;
    /** The message id of a status is an index key, so its length is bounded. */
    static final int MAX_STATUS_MESSAGE_ID_LENGTH = 512;

    private static final Set<String> STORED_STATUSES = Set.of("sent", "delivered", "read", "failed");

    private static final Pattern TIMESTAMP_DIGITS = Pattern.compile("^[0-9]{1,12}$");
    private static final long MAX_TIMESTAMP_SECONDS = 999_999_999_999L;

    record InboundMessage(
            String waMessageId,
            String waId,
            @Nullable String profileName,
            String type,
            @Nullable String text,
            @Nullable Instant sentAt,
            @Nullable String replyId) {

        InboundMessage {
            Objects.requireNonNull(waMessageId, "waMessageId");
            Objects.requireNonNull(waId, "waId");
            Objects.requireNonNull(type, "type");
        }
    }

    record DeliveryStatus(String waMessageId, String status, @Nullable Integer errorCode) {

        DeliveryStatus {
            Objects.requireNonNull(waMessageId, "waMessageId");
            Objects.requireNonNull(status, "status");
        }
    }

    private WebhookPayload() {
    }

    static List<InboundMessage> messages(JsonNode root) {
        if (root == null || !root.isObject()) {
            return List.of();
        }
        List<InboundMessage> result = new ArrayList<>();
        for (JsonNode entry : each(root.path("entry"))) {
            for (JsonNode change : each(entry.path("changes"))) {
                if (!"messages".equals(string(change.path("field")))) {
                    continue;
                }
                JsonNode value = change.path("value");
                Map<String, String> namesByWaId = contactNames(value.path("contacts"));
                for (JsonNode message : each(value.path("messages"))) {
                    String id = nonBlank(message.path("id"));
                    String from = nonBlank(message.path("from"));
                    String type = nonBlank(message.path("type"));
                    if (id == null || from == null || type == null || !STORED_TYPES.contains(type)) {
                        continue;
                    }
                    JsonNode reply = interactiveReply(message.path("interactive"));
                    String text = switch (type) {
                        case "text" -> string(message.path("text").path("body"));
                        case "interactive" -> reply != null ? string(reply.path("title")) : null;
                        case "button" -> string(message.path("button").path("text"));
                        default -> null;
                    };
                    String replyId = switch (type) {
                        case "interactive" -> reply != null ? replyId(reply.path("id")) : null;
                        case "button" -> replyId(message.path("button").path("payload"));
                        default -> null;
                    };
                    result.add(new InboundMessage(
                            id,
                            from,
                            namesByWaId.get(from),
                            type,
                            text,
                            sentAt(message.path("timestamp")),
                            replyId));
                }
            }
        }
        return List.copyOf(result);
    }

    static List<DeliveryStatus> statuses(JsonNode root) {
        if (root == null || !root.isObject()) {
            return List.of();
        }
        List<DeliveryStatus> result = new ArrayList<>();
        for (JsonNode entry : each(root.path("entry"))) {
            for (JsonNode change : each(entry.path("changes"))) {
                if (!"messages".equals(string(change.path("field")))) {
                    continue;
                }
                for (JsonNode node : each(change.path("value").path("statuses"))) {
                    String id = nonBlank(node.path("id"));
                    String status = string(node.path("status"));
                    if (id == null
                            || id.codePointCount(0, id.length()) > MAX_STATUS_MESSAGE_ID_LENGTH
                            || status == null
                            || !STORED_STATUSES.contains(status)) {
                        continue;
                    }
                    Integer errorCode = "failed".equals(status) ? errorCode(node.path("errors")) : null;
                    result.add(new DeliveryStatus(id, status, errorCode));
                }
            }
        }
        return List.copyOf(result);
    }

    private static @Nullable Integer errorCode(JsonNode errors) {
        JsonNode code = errors.path(0).path("code");
        return code.isIntegralNumber() && code.canConvertToInt() ? code.intValue() : null;
    }

    private static @Nullable JsonNode interactiveReply(JsonNode interactive) {
        String subtype = string(interactive.path("type"));
        if ("button_reply".equals(subtype) || "list_reply".equals(subtype)) {
            return interactive.path(subtype);
        }
        return null;
    }

    private static @Nullable String replyId(JsonNode node) {
        String id = nonBlank(node);
        if (id == null || id.codePointCount(0, id.length()) > MAX_REPLY_ID_LENGTH) {
            return null;
        }
        return id;
    }

    private static Map<String, String> contactNames(JsonNode contacts) {
        Map<String, String> names = new HashMap<>();
        for (JsonNode contact : each(contacts)) {
            String waId = nonBlank(contact.path("wa_id"));
            String profileName = name(string(contact.path("profile").path("name")));
            if (waId != null && profileName != null) {
                names.put(waId, profileName);
            }
        }
        return names;
    }

    private static Iterable<JsonNode> each(JsonNode node) {
        return node != null && node.isArray() ? node : List.of();
    }

    private static @Nullable String string(JsonNode node) {
        return node != null && node.isString() ? node.asString() : null;
    }

    private static @Nullable String nonBlank(JsonNode node) {
        String raw = string(node);
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static @Nullable String name(@Nullable String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.codePointCount(0, trimmed.length()) <= MAX_NAME_LENGTH) {
            return trimmed;
        }
        int endIndex = trimmed.offsetByCodePoints(0, MAX_NAME_LENGTH);
        return trimmed.substring(0, endIndex);
    }

    private static @Nullable Instant sentAt(JsonNode node) {
        if (node == null) {
            return null;
        }
        long seconds;
        String text = string(node);
        if (text != null) {
            if (!TIMESTAMP_DIGITS.matcher(text).matches()) {
                return null;
            }
            seconds = Long.parseLong(text);
        } else if (node.isIntegralNumber() && node.canConvertToLong()) {
            seconds = node.longValue();
        } else {
            return null;
        }
        return seconds > 0 && seconds <= MAX_TIMESTAMP_SECONDS ? Instant.ofEpochSecond(seconds) : null;
    }
}
