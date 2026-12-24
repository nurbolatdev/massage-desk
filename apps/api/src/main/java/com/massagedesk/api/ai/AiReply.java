package com.massagedesk.api.ai;

import org.jspecify.annotations.Nullable;

/** Text returned by the model; a token count is {@code null} when the response has no usable one. */
record AiReply(String text, @Nullable Integer inputTokens, @Nullable Integer outputTokens) {

    /** The text is left out: it is part of the conversation and must not reach logs. */
    @Override
    public String toString() {
        return "AiReply[text=<hidden>, inputTokens=" + inputTokens + ", outputTokens=" + outputTokens + "]";
    }
}
