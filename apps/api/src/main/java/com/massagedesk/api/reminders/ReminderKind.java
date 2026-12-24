package com.massagedesk.api.reminders;

import java.util.Locale;

/** When the client is reminded about a visit. */
enum ReminderKind {

    DAY_BEFORE(1),
    SAME_DAY(0);

    private final int daysAhead;

    ReminderKind(int daysAhead) {
        this.daysAhead = daysAhead;
    }

    /** Days from the day of sending to the day of the visit. */
    int daysAhead() {
        return daysAhead;
    }

    /** The value stored in {@code visit_reminders.kind}. */
    String column() {
        return name().toLowerCase(Locale.ROOT);
    }
}
