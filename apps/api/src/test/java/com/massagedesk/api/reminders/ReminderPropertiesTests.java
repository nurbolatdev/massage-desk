package com.massagedesk.api.reminders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.massagedesk.api.reminders.ReminderProperties.Reminder;
import java.time.LocalTime;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class ReminderPropertiesTests {

    private static final LocalTime TIME = LocalTime.of(18, 0);
    private static final Reminder OFF = new Reminder("", TIME);

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "   "})
    void reminderWithoutTemplateNameIsOff(String name) {
        Reminder reminder = new Reminder(name, TIME);

        assertThat(reminder.enabled()).isFalse();
        assertThat(reminder.template()).isEmpty();
    }

    @Test
    void reminderWithTemplateNameIsOn() {
        ReminderProperties properties =
                new ReminderProperties("ru", new Reminder("reminder_day_before", TIME), OFF);

        assertThat(properties.dayBefore().enabled()).isTrue();
    }

    @Test
    void invalidTemplateNameIsRejected() {
        Reminder invalid = new Reminder("Reminder-1", TIME);

        assertThatIllegalArgumentException().isThrownBy(() -> new ReminderProperties("ru", invalid, OFF));
        assertThatIllegalArgumentException().isThrownBy(() -> new ReminderProperties("ru", OFF, invalid));
    }

    @Test
    void invalidLanguageIsRejectedEvenWhileRemindersAreOff() {
        assertThatIllegalArgumentException().isThrownBy(() -> new ReminderProperties("russian", OFF, OFF));
    }

    @Test
    void timeMustBeBeforeTenInTheEvening() {
        assertThat(new Reminder("", LocalTime.of(21, 59)).time()).isEqualTo(LocalTime.of(21, 59));
        assertThatIllegalArgumentException().isThrownBy(() -> new Reminder("", LocalTime.of(22, 0)));
        assertThatIllegalArgumentException().isThrownBy(() -> new Reminder("", null));
    }

    @Test
    void eachKindHasItsOwnReminder() {
        Reminder dayBefore = new Reminder("reminder_day_before", TIME);
        Reminder sameDay = new Reminder("reminder_same_day", LocalTime.of(8, 30));
        ReminderProperties properties = new ReminderProperties("ru", dayBefore, sameDay);

        assertThat(properties.of(ReminderKind.DAY_BEFORE)).isEqualTo(dayBefore);
        assertThat(properties.of(ReminderKind.SAME_DAY)).isEqualTo(sameDay);
    }

    @Test
    void bindsFromConfiguration() {
        new ApplicationContextRunner()
                .withUserConfiguration(ReminderConfig.class)
                .withPropertyValues(
                        "app.reminders.language=kk",
                        "app.reminders.day-before.template=reminder_day_before",
                        "app.reminders.day-before.time=19:15",
                        "app.reminders.same-day.template=reminder_same_day",
                        "app.reminders.same-day.time=07:45")
                .run(context -> assertThat(context.getBean(ReminderProperties.class))
                        .isEqualTo(new ReminderProperties(
                                "kk",
                                new Reminder("reminder_day_before", LocalTime.of(19, 15)),
                                new Reminder("reminder_same_day", LocalTime.of(7, 45)))));
    }
}
