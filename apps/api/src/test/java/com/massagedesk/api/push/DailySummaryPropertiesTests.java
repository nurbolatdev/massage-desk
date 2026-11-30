package com.massagedesk.api.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalTime;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import tools.jackson.databind.json.JsonMapper;

class DailySummaryPropertiesTests {

    @Test
    void defaultsWhenValuesAreNull() {
        DailySummaryProperties props = new DailySummaryProperties(null, null);
        assertThat(props.enabled()).isTrue();
        assertThat(props.time()).isEqualTo(LocalTime.of(8, 0));
    }

    @ParameterizedTest
    @ValueSource(strings = {"22:00", "23:59"})
    void rejectsTimeAtOrAfterTwentyTwoHundred(String invalidTime) {
        LocalTime time = LocalTime.parse(invalidTime);
        assertThatThrownBy(() -> new DailySummaryProperties(true, time))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("app.summary.time must be before 22:00");
    }

    @Test
    void acceptsTwentyOneFiftyNine() {
        DailySummaryProperties props = new DailySummaryProperties(false, LocalTime.of(21, 59));
        assertThat(props.enabled()).isFalse();
        assertThat(props.time()).isEqualTo(LocalTime.of(21, 59));
    }

    @Test
    void contextBindsPropertiesFromConfiguration() {
        new ApplicationContextRunner()
                .withBean(JsonMapper.class, () -> JsonMapper.builder().build())
                .withUserConfiguration(PushConfig.class)
                .withPropertyValues(
                        "app.summary.enabled=false",
                        "app.summary.time=07:30")
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    DailySummaryProperties props = context.getBean(DailySummaryProperties.class);
                    assertThat(props.enabled()).isFalse();
                    assertThat(props.time()).isEqualTo(LocalTime.of(7, 30));
                });
    }

    @Test
    void contextUsesDefaultsWithoutSummaryProperties() {
        new ApplicationContextRunner()
                .withBean(JsonMapper.class, () -> JsonMapper.builder().build())
                .withUserConfiguration(PushConfig.class)
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    DailySummaryProperties props = context.getBean(DailySummaryProperties.class);
                    assertThat(props.enabled()).isTrue();
                    assertThat(props.time()).isEqualTo(LocalTime.of(8, 0));
                });
    }
}
