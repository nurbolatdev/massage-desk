package com.massagedesk.api;

import org.hibernate.resource.jdbc.spi.StatementInspector;
import org.jspecify.annotations.Nullable;

/**
 * Counts the SQL statements Hibernate prepares on the current thread while {@link #count} runs.
 * Statements of other threads, such as scheduled jobs, are not counted.
 */
public class StatementCounter implements StatementInspector {

    public static final String PROPERTY =
            "spring.jpa.properties.hibernate.session_factory.statement_inspector=com.massagedesk.api.StatementCounter";

    private static final ThreadLocal<int @Nullable []> COUNT = new ThreadLocal<>();

    public static int count(Runnable action) {
        int[] counter = new int[1];
        COUNT.set(counter);
        try {
            action.run();
            return counter[0];
        } finally {
            COUNT.remove();
        }
    }

    @Override
    public String inspect(String sql) {
        int[] counter = COUNT.get();
        if (counter != null) {
            counter[0]++;
        }
        return sql;
    }
}
