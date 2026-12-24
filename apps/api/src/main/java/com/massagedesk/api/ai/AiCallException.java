package com.massagedesk.api.ai;

import java.util.Objects;
import org.jspecify.annotations.Nullable;

/**
 * Unchecked failure of a call to the model. The exception message holds only the reason and the
 * HTTP status ({@code 0} when there was no response).
 */
class AiCallException extends RuntimeException {

    enum Reason {
        NOT_CONFIGURED,
        TIMEOUT,
        UNAUTHORIZED,
        RATE_LIMITED,
        UNAVAILABLE,
        REJECTED,
        INVALID_RESPONSE
    }

    private final Reason reason;
    private final int httpStatus;

    AiCallException(Reason reason, int httpStatus) {
        this(reason, httpStatus, null);
    }

    AiCallException(Reason reason, int httpStatus, @Nullable Throwable cause) {
        super("AI call failed: " + Objects.requireNonNull(reason, "reason")
                + " (HTTP " + httpStatus + ")", cause);
        this.reason = reason;
        this.httpStatus = httpStatus;
    }

    Reason reason() {
        return reason;
    }

    int httpStatus() {
        return httpStatus;
    }
}
