package com.massagedesk.api.booking;

/**
 * When an appointment counts as a visit: done, or confirmed and already ended. SQL condition over
 * {@code appointments} aliased {@code a}; needs the named parameter {@code :now} (timestamptz). Used
 * by client stats and dashboard statistics, so both count visits the same way.
 */
public final class VisitRule {

    public static final String SQL =
            "(a.status = 'done' or (a.status = 'confirmed' and upper(a.period) <= cast(:now as timestamptz)))";

    private VisitRule() {
    }
}
