package com.massagedesk.api.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import tools.jackson.databind.json.JsonMapper;

class AiPropertiesTests {

    private static final String URL = "https://model.test/v1/chat";
    private static final String MODEL = "test-model";
    private static final String KEY = "secret-test-key-123456";

    @Test
    void defaultsWhenValuesAreNull() {
        AiProperties props = new AiProperties(null, null, null, null, null);

        assertThat(props.url()).isEmpty();
        assertThat(props.model()).isEmpty();
        assertThat(props.apiKey()).isEmpty();
        assertThat(props.connectTimeout()).isEqualTo(Duration.ofSeconds(5));
        assertThat(props.readTimeout()).isEqualTo(Duration.ofSeconds(30));
        assertThat(props.configured()).isFalse();
        assertThat(props.toString()).contains("apiKey=<empty>");
    }

    @ParameterizedTest
    @CsvSource({
            "'', test-model, key",
            "https://model.test/v1/chat, '', key",
            "https://model.test/v1/chat, test-model, ''"
    })
    void notConfiguredWhenAnyValueIsEmpty(String url, String model, String apiKey) {
        assertThat(new AiProperties(url, model, apiKey, null, null).configured()).isFalse();
    }

    @Test
    void configuredWithAllThreeValuesKeptAsTheyAre() {
        AiProperties props = new AiProperties(URL + "/", MODEL, KEY, null, null);

        assertThat(props.configured()).isTrue();
        assertThat(props.url()).isEqualTo(URL + "/");
        assertThat(props.model()).isEqualTo(MODEL);
        assertThat(props.apiKey()).isEqualTo(KEY);
    }

    @Test
    void toStringMasksApiKey() {
        AiProperties props = new AiProperties(URL, MODEL, KEY, null, null);

        assertThat(props.toString())
                .contains("apiKey=***")
                .contains("url=" + URL)
                .contains("model=" + MODEL)
                .doesNotContain(KEY);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "http://model.test/v1/chat",
            "ftp://model.test/v1/chat",
            "https:///v1/chat",
            "model.test/v1/chat",
            "https://model.test/v1/chat?q=1",
            "https://model.test/v1/chat#f",
            "https://u:p@model.test/v1/chat",
            "https://model.test/bad path"
    })
    void rejectsInvalidUrlsWithoutLeakingValue(String invalidUrl) {
        assertThatThrownBy(() -> new AiProperties(invalidUrl, MODEL, KEY, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("app.ai.url must be an https URL without query")
                .hasNoCause();
    }

    @ParameterizedTest
    @ValueSource(strings = {" ", "bad value", "bad\n", "bad\r", "bad\tvalue", "bad-значение"})
    void rejectsModelAndKeyOutsidePrintableAsciiWithoutLeakingValue(String badValue) {
        assertThatThrownBy(() -> new AiProperties(URL, badValue, KEY, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("app.ai.model must contain only printable ASCII without spaces");
        assertThatThrownBy(() -> new AiProperties(URL, MODEL, badValue, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("app.ai.api-key must contain only printable ASCII without spaces");
    }

    @Test
    void limitsModelLength() {
        assertThat(new AiProperties(URL, "m".repeat(200), KEY, null, null).model()).hasSize(200);

        assertThatThrownBy(() -> new AiProperties(URL, "m".repeat(201), KEY, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("app.ai.model must be at most 200 characters");
    }

    @ParameterizedTest
    @ValueSource(longs = {0, -1, 121})
    void rejectsOutOfRangeTimeouts(long seconds) {
        Duration invalid = Duration.ofSeconds(seconds);

        assertThatThrownBy(() -> new AiProperties(URL, MODEL, KEY, invalid, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("app.ai.connect-timeout");
        assertThatThrownBy(() -> new AiProperties(URL, MODEL, KEY, null, invalid))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("app.ai.read-timeout");
    }

    @Test
    void acceptsBoundaryTimeouts() {
        AiProperties props = new AiProperties(
                URL, MODEL, KEY, Duration.ofMillis(1), Duration.ofSeconds(120));

        assertThat(props.connectTimeout()).isEqualTo(Duration.ofMillis(1));
        assertThat(props.readTimeout()).isEqualTo(Duration.ofSeconds(120));
    }

    @Test
    void contextBindsPropertiesFromConfiguration() {
        new ApplicationContextRunner()
                .withBean(JsonMapper.class, () -> JsonMapper.builder().build())
                .withUserConfiguration(AiConfig.class)
                .withPropertyValues(
                        "app.ai.url=" + URL,
                        "app.ai.model=" + MODEL,
                        "app.ai.api-key=" + KEY,
                        "app.ai.connect-timeout=4s",
                        "app.ai.read-timeout=45s")
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    AiProperties props = context.getBean(AiProperties.class);
                    assertThat(props.url()).isEqualTo(URL);
                    assertThat(props.model()).isEqualTo(MODEL);
                    assertThat(props.apiKey()).isEqualTo(KEY);
                    assertThat(props.connectTimeout()).isEqualTo(Duration.ofSeconds(4));
                    assertThat(props.readTimeout()).isEqualTo(Duration.ofSeconds(45));
                });
    }

    @Test
    void contextStartsNotConfiguredWithEmptyValues() {
        new ApplicationContextRunner()
                .withBean(JsonMapper.class, () -> JsonMapper.builder().build())
                .withUserConfiguration(AiConfig.class)
                .withPropertyValues("app.ai.url=", "app.ai.model=", "app.ai.api-key=")
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    assertThat(context.getBean(AiProperties.class).configured()).isFalse();
                });
    }
}
