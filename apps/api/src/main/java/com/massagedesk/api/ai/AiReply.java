package com.massagedesk.api.ai;

import org.jspecify.annotations.Nullable;

/** Text returned by the model; a token count is {@code null} when the response has no usable one. */
record AiReply(String text, @Nullable Integer inputTokens, @Nullable Integer outputTokens) {
}
