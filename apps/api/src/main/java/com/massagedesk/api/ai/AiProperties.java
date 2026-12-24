package com.massagedesk.api.ai;

import java.net.URI;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Model settings from {@code application.yml}.
 *
 * <p>{@code url} is the full request endpoint (not a base URL). Any empty value of {@code url},
 * {@code model} or {@code apiKey} leaves the assistant disabled.
 */
@ConfigurationProperties("app.ai")
record AiProperties(
        String url,
        String model,
        String apiKey,
        Duration connectTimeout,
        Duration readTimeout) {

    private static final Duration DEFAULT_CONNECT_TIMEOUT = Duration.ofSeconds(5);
    private static final Duration DEFAULT_READ_TIMEOUT = Duration.ofSeconds(30);
    private static final Duration MAX_TIMEOUT = Duration.ofSeconds(120);
    private static final int MAX_MODEL_LENGTH = 200;

    AiProperties {
        url = normalizeUrl(url);
        model = normalizeText("app.ai.model", model);
        if (model.length() > MAX_MODEL_LENGTH) {
            throw new IllegalArgumentException("app.ai.model must be at most 200 characters");
        }
        apiKey = normalizeText("app.ai.api-key", apiKey);
        connectTimeout = validateTimeout(
                "app.ai.connect-timeout", connectTimeout, DEFAULT_CONNECT_TIMEOUT);
        readTimeout = validateTimeout("app.ai.read-timeout", readTimeout, DEFAULT_READ_TIMEOUT);
    }

    boolean configured() {
        return !url.isEmpty() && !model.isEmpty() && !apiKey.isEmpty();
    }

    @Override
    public String toString() {
        String maskedKey = apiKey.isEmpty() ? "<empty>" : "***";
        return "AiProperties[url=" + url
                + ", model=" + model
                + ", apiKey=" + maskedKey
                + ", connectTimeout=" + connectTimeout
                + ", readTimeout=" + readTimeout + "]";
    }

    private static String normalizeUrl(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        URI uri;
        try {
            uri = URI.create(value);
        } catch (IllegalArgumentException e) {
            // the cause repeats the value, so it is not attached
            throw invalidUrl();
        }
        if (!"https".equals(uri.getScheme())
                || uri.getHost() == null
                || uri.getHost().isEmpty()
                || uri.getRawQuery() != null
                || uri.getRawFragment() != null
                || uri.getUserInfo() != null) {
            throw invalidUrl();
        }
        return value;
    }

    private static IllegalArgumentException invalidUrl() {
        return new IllegalArgumentException("app.ai.url must be an https URL without query");
    }

    private static String normalizeText(String property, String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c < 0x21 || c > 0x7E) {
                throw new IllegalArgumentException(
                        property + " must contain only printable ASCII without spaces");
            }
        }
        return value;
    }

    private static Duration validateTimeout(String property, Duration value, Duration defaultValue) {
        if (value == null) {
            return defaultValue;
        }
        if (value.isZero() || value.isNegative() || value.compareTo(MAX_TIMEOUT) > 0) {
            throw new IllegalArgumentException(
                    property + " must be greater than 0s and at most 120s");
        }
        return value;
    }
}
